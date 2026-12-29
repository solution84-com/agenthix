// agenthix-computers run <settings.json>
//                    unpack <disk.qcow2> <disk.raw>
//                    home                            (this home's public address, whatever VPN is on)
//                    machine <folder> <GB> <processors> [refused address…]   (its own child, one for each Computer)
import Computers
import Foundation

func fail(_ why: Error) -> Never { FileHandle.standardError.write(Data("\(why)\n".utf8)); exit(1) }
/// What must live as long as the program does. The compiler lets go of a local that nothing reads again.
var kept: [Any] = []
let said = Array(CommandLine.arguments.dropFirst())
do {
  switch said.first {
  case "unpack" where said.count == 3:
    try unpackDisk(from: URL(fileURLWithPath: said[1]), to: URL(fileURLWithPath: said[2]))
    exit(0)
  case "home" where said.count == 1:
    guard let ip = homeAddress() else { throw Problem("This home's public address could not be found.") }
    print(text(ip))
    exit(0)
  case "machine" where said.count >= 4:
    guard let gb = Int(said[2]), let cpus = Int(said[3]) else { throw Problem("That is not a size.") }
    let refused = try said.dropFirst(4).map { a in guard let ip = address(a) else { throw Problem("That is not an address.") }; return ip }
    try runMachine(URL(fileURLWithPath: said[1]), gb: gb, cpus: cpus, refused: refused)
  case "run" where said.count == 2: break
  default: throw Problem("agenthix-computers run <settings.json> | unpack <disk.qcow2> <disk.raw> | home")
  }

  signal(SIGPIPE, SIG_IGN)
  allowManyFiles()
  let settings = try Settings.read(said[1]), site = try settings.site(), work = DispatchQueue(label: "asks")
  let computers = try Computers(settings, site)
  for s in [SIGTERM, SIGINT, SIGHUP] {
    signal(s, SIG_IGN)
    let its = DispatchSource.makeSignalSource(signal: s, queue: .main)
    its.setEventHandler { work.sync { computers.endAll() }; exit(0) }
    its.resume()
    kept.append(its)
  }
  let look = DispatchSource.makeTimerSource(queue: work)
  look.schedule(deadline: .now() + 5, repeating: 5)
  look.setEventHandler { computers.look() }
  look.resume()
  let asks = Asks(site, computers, on: work)
  kept += [look, asks, computers]
  asks.keepAsking()
  dispatchMain()
} catch { fail(error) }
