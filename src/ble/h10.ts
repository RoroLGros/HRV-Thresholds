// Connection to a Polar H10 (or any standard heart rate strap) with Web Bluetooth.
//
// Works in Chrome/Edge (Android, Mac, Windows) and in the Bluefy browser on iPhone.
// One shared connection for the whole app, so it survives screen changes.
//
// Usage:
//   h10.connect()                 // must be called from a button click
//   h10.subscribe(state => ...)   // connection state, HR, contact, battery
//   h10.onBeats(rr => ...)        // every RR interval received (ms)

import { parseHeartRateMeasurement, type SkinContact } from './heartRate'
import { parsePmdFrame, PMD_CONTROL, PMD_DATA, PMD_SERVICE, START_ECG, startAcc, STOP_ACC, STOP_ECG, type SensorFrame } from './pmd'

export type ConnectionStatus = 'unsupported' | 'disconnected' | 'connecting' | 'connected' | 'reconnecting'

export interface H10State {
  status: ConnectionStatus
  deviceName: string | null
  hr: number | null
  contact: SkinContact
  battery: number | null
  /** Time (ms, Date.now()) when the strap (re)connected: its first seconds are skipped. */
  connectedAt: number | null
  /** Time (ms, Date.now()) of the last data received; used to detect a silent strap. */
  lastDataAt: number | null
  error: string | null
  /** Raw ECG and accelerometer (for breathing): optional, only while recording. */
  sensors: 'off' | 'on' | 'unavailable'
}

type StateListener = (s: H10State) => void
type SensorListener = (frame: SensorFrame, receivedAt: number, accHz: number) => void
type BeatsListener = (rr: number[], receivedAt: number) => void

const MAX_RECONNECT_ATTEMPTS = 5

export function isBluetoothAvailable(): boolean {
  return typeof navigator !== 'undefined' && 'bluetooth' in navigator
}

class H10Connection {
  private state: H10State = {
    status: isBluetoothAvailable() ? 'disconnected' : 'unsupported',
    deviceName: null,
    hr: null,
    contact: 'unknown',
    battery: null,
    connectedAt: null,
    lastDataAt: null,
    error: null,
    sensors: 'off',
  }
  private device: BluetoothDevice | null = null
  private userDisconnected = false
  private stateListeners = new Set<StateListener>()
  private beatsListeners = new Set<BeatsListener>()
  private sensorListeners = new Set<SensorListener>()
  private sensorsWanted = false
  private control: BluetoothRemoteGATTCharacteristic | null = null
  private sensorData: BluetoothRemoteGATTCharacteristic | null = null
  private accHz: 50 | 200 = 50
  /** Bluetooth allows one operation at a time: sensor commands wait for each other. */
  private queue: Promise<void> = Promise.resolve()

  getState(): H10State {
    return this.state
  }

  subscribe(listener: StateListener): () => void {
    this.stateListeners.add(listener)
    listener(this.state)
    return () => this.stateListeners.delete(listener)
  }

  onBeats(listener: BeatsListener): () => void {
    this.beatsListeners.add(listener)
    return () => this.beatsListeners.delete(listener)
  }

  onSensor(listener: SensorListener): () => void {
    this.sensorListeners.add(listener)
    return () => this.sensorListeners.delete(listener)
  }

  /** Never throws: without these sensors the recording works as before. */
  startSensors() {
    this.sensorsWanted = true
    this.queue = this.queue.then(() => this.openSensors()).catch(() => this.set({ sensors: 'unavailable' }))
  }

  stopSensors() {
    this.sensorsWanted = false
    this.queue = this.queue
      .then(async () => {
        const control = this.control
        this.control = null
        if (!control || this.state.status !== 'connected') return
        await control.writeValueWithResponse(STOP_ECG)
        await control.writeValueWithResponse(STOP_ACC)
      })
      .catch(() => undefined)
      .then(() => this.set({ sensors: 'off' }))
  }

  private async openSensors() {
    const gatt = this.device?.gatt
    if (!this.sensorsWanted || !gatt?.connected) return
    const service = await gatt.getPrimaryService(PMD_SERVICE)
    const control = await service.getCharacteristic(PMD_CONTROL)
    const data = await service.getCharacteristic(PMD_DATA)
    // Only one listener, even if the browser returns a new object: no sample counted twice.
    this.sensorData?.removeEventListener('characteristicvaluechanged', this.handleSensorData)
    this.sensorData = data
    data.addEventListener('characteristicvaluechanged', this.handleSensorData)
    // The strap answers commands on the control characteristic: listen before writing.
    await control.startNotifications().catch(() => undefined)
    await data.startNotifications()
    this.control = control
    this.accHz = 50
    await control.writeValueWithResponse(startAcc(50))
    if (!(await this.gotAcc())) {
      this.accHz = 200
      await control.writeValueWithResponse(startAcc(200))
    }
    await control.writeValueWithResponse(START_ECG)
    this.set({ sensors: 'on' })
  }

  /** Did accelerometer data arrive within 3 s? */
  private gotAcc(): Promise<boolean> {
    return new Promise((resolve) => {
      const stop = this.onSensor((f) => f.kind === 'acc' && done(true))
      const timer = setTimeout(() => done(false), 3000)
      const done = (ok: boolean) => {
        clearTimeout(timer)
        stop()
        resolve(ok)
      }
    })
  }

  private handleSensorData = (event: Event) => {
    const value = (event.target as BluetoothRemoteGATTCharacteristic).value
    const frame = value && parsePmdFrame(value)
    if (frame) for (const l of this.sensorListeners) l(frame, Date.now(), this.accHz)
  }

  private set(patch: Partial<H10State>) {
    this.state = { ...this.state, ...patch }
    for (const l of this.stateListeners) l(this.state)
  }

  /** Opens the browser's device picker. Must be triggered by a user click. */
  async connect(): Promise<void> {
    if (!isBluetoothAvailable()) return
    this.set({ status: 'connecting', error: null })
    try {
      // The browser shows its own list of nearby devices. We only list Polar chest straps
      // (H10/H9): wrist watches and optical sensors are not valid for alpha1.
      const device = await navigator.bluetooth.requestDevice({
        filters: [{ namePrefix: 'Polar H10' }, { namePrefix: 'Polar H9' }],
        optionalServices: ['battery_service', PMD_SERVICE],
      })
      this.device = device
      this.userDisconnected = false
      device.addEventListener('gattserverdisconnected', this.handleDisconnect)
      await this.setup(device)
    } catch (e) {
      // The user closing the picker is not an error worth showing.
      const cancelled = e instanceof DOMException && e.name === 'NotFoundError'
      this.set({ status: 'disconnected', error: cancelled ? null : String(e) })
    }
  }

  disconnect(): void {
    this.userDisconnected = true
    this.device?.gatt?.disconnect()
    this.set({ status: 'disconnected', hr: null, contact: 'unknown', lastDataAt: null })
  }

  private async setup(device: BluetoothDevice) {
    const server = await device.gatt!.connect()
    const hrService = await server.getPrimaryService('heart_rate')
    const measurement = await hrService.getCharacteristic('heart_rate_measurement')
    measurement.addEventListener('characteristicvaluechanged', this.handleMeasurement)
    await measurement.startNotifications()
    this.set({ status: 'connected', deviceName: device.name ?? 'Polar H10', error: null, connectedAt: Date.now() })

    // Battery is optional: some straps do not expose it.
    try {
      const batteryService = await server.getPrimaryService('battery_service')
      const level = await batteryService.getCharacteristic('battery_level')
      this.set({ battery: (await level.readValue()).getUint8(0) })
    } catch {
      this.set({ battery: null })
    }
    // After a dropped connection during a recording.
    if (this.sensorsWanted) this.startSensors()
  }

  private handleMeasurement = (event: Event) => {
    const value = (event.target as BluetoothRemoteGATTCharacteristic).value
    if (!value) return
    const m = parseHeartRateMeasurement(value)
    const now = Date.now()
    this.set({ hr: m.hr, contact: m.contact, lastDataAt: now })
    if (m.rr.length) for (const l of this.beatsListeners) l(m.rr, now)
  }

  private handleDisconnect = async () => {
    if (this.userDisconnected || !this.device) {
      this.set({ status: 'disconnected' })
      return
    }
    // Unexpected drop (strap out of range, phone hiccup): try to reconnect.
    for (let attempt = 1; attempt <= MAX_RECONNECT_ATTEMPTS; attempt++) {
      if (this.userDisconnected) return
      this.set({ status: 'reconnecting' })
      try {
        await this.setup(this.device)
        return
      } catch {
        await new Promise((r) => setTimeout(r, 1000 * attempt))
      }
    }
    this.set({ status: 'disconnected', error: 'reconnect_failed' })
  }
}

/** The single shared connection used by the whole app. */
export const h10 = new H10Connection()
