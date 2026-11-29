/**
 * Run before Mermaid is loaded. Nothing written in a diagram can run script (the drawing's policy takes only its own
 * file), so this is a second line, not the boundary: WebRTC's constructors are taken away for good, as a page's guard
 * does, and `window.open`, which Mermaid calls for a Gantt task's link, does nothing.
 */
const RTC = [
  'RTCPeerConnection', 'webkitRTCPeerConnection', 'mozRTCPeerConnection', 'RTCDataChannel', 'RTCIceTransport',
  'RTCDtlsTransport', 'RTCSctpTransport', 'RTCIceCandidate', 'RTCSessionDescription', 'RTCRtpSender', 'RTCRtpReceiver',
  'RTCRtpTransceiver', 'RTCCertificate', 'RTCPeerConnectionIceEvent', 'RTCDTMFSender',
]
for (const name of RTC) {
  try {
    Object.defineProperty(window, name, { value: undefined, writable: false, configurable: false, enumerable: false })
  } catch { /* not there to take */ }
}
try {
  Object.defineProperty(window, 'open', { value: () => null, writable: false, configurable: false })
} catch { /* kept as it is: the frame's sandbox gives it no pop-ups anyway */ }

export {}
