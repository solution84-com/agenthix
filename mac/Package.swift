// swift-tools-version: 6.0
import PackageDescription

let package = Package(
  name: "agenthix-computers",
  platforms: [.macOS(.v14)],
  targets: [
    .target(name: "Computers", swiftSettings: [.swiftLanguageMode(.v5)]),
    .executableTarget(name: "agenthix-computers", dependencies: ["Computers"], swiftSettings: [.swiftLanguageMode(.v5)]),
    .testTarget(name: "ComputersTests", dependencies: ["Computers"], swiftSettings: [.swiftLanguageMode(.v5)]),
  ]
)
