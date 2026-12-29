import Foundation

@_silgen_name("sandbox_init") private func sandboxInit(_ profile: UnsafePointer<CChar>, _ flags: UInt64, _ error: UnsafeMutablePointer<UnsafeMutablePointer<CChar>?>) -> Int32

func sandboxProfile(_ path: String) -> String {
  """
  (version 1)
  (deny default)
  (import "system.sb")
  (allow file-read* file-write* file-issue-extension (subpath "\(path)"))
  (allow file-read-metadata)
  (allow network-outbound (remote ip))
  (allow mach-lookup (global-name "com.apple.SystemConfiguration.configd"))
  (allow mach-lookup (xpc-service-name "com.apple.Virtualization.VirtualMachine"))
  """
}

/// From here on this process can open its own Computer's folder, reach the network and ask macOS to run a machine: none
/// of the user's files, no other program. What it starts, macOS's own machine included, gets no more through it.
func enterSandbox(_ folder: String) throws {
  guard let real = realpath(folder, nil) else { throw Problem("The Computer's folder isn't there.") }
  defer { free(real) }
  let path = String(cString: real)
  guard !path.contains(where: { "\"\\\n".contains($0) }) else { throw Problem("The Computer's folder has a name that can't be used.") }
  var why: UnsafeMutablePointer<CChar>?
  guard sandboxInit(sandboxProfile(path), 0, &why) == 0 else { throw Problem("macOS did not close this Computer in: \(why.map { String(cString: $0) } ?? "no reason given")") }
}
