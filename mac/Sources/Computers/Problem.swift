import Foundation

/// Said to the Site or in the log, so in words that name no path of this Mac.
public struct Problem: Error, CustomStringConvertible {
  public let description: String
  public init(_ description: String) { self.description = description }
}

let clock = ISO8601DateFormatter()
public func say(_ text: String) { FileHandle.standardOutput.write(Data("\(clock.string(from: Date())) \(text)\n".utf8)) }
