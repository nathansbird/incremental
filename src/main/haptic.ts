type Tap = () => void

const LEVEL_CHANGE = 2
const NOW = 1

let ready: Promise<Tap | null> | null = null

/** Electron has no haptics API, so this reaches AppKit's NSHapticFeedbackManager through the Objective-C runtime. */
async function load(): Promise<Tap | null> {
  if (process.platform !== 'darwin') return null
  try {
    const koffi = await import('koffi')
    const objc = koffi.load('/usr/lib/libobjc.A.dylib')
    const getClass = objc.func('objc_getClass', 'void *', ['str'])
    const selector = objc.func('sel_registerName', 'void *', ['str'])
    const send = objc.func('objc_msgSend', 'void *', ['void *', 'void *'])
    const perform = objc.func('objc_msgSend', 'void', ['void *', 'void *', 'long', 'ulong'])
    const performer = send(getClass('NSHapticFeedbackManager'), selector('defaultPerformer'))
    const pattern = selector('performFeedbackPattern:performanceTime:')
    if (!performer) return null
    return () => perform(performer, pattern, LEVEL_CHANGE, NOW)
  } catch {
    return null
  }
}

export function prepare() {
  ready ??= load()
}

/** One tap on a Force Touch trackpad. macOS plays it only while fingers are on the trackpad. */
export function tap() {
  prepare()
  void ready!.then((fn) => fn?.())
}
