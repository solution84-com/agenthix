/**
 * What no agent reaches: the whole link-local range, where every cloud provider puts its metadata and credential
 * services (AWS, Google Cloud, Azure, Tencent Cloud, container task credentials and others), and the two addresses
 * outside it that providers use. A range, so no provider's address has to be known by name.
 */
export const METADATA_ADDRESSES: readonly string[] = [
  '169.254.0.0/16',
  // Azure: the WireServer, which hands a machine its configuration and certificates.
  '168.63.129.16',
  // Alibaba Cloud: its metadata service.
  '100.100.100.200',
]

/**
 * Every IPv4 range that is not the public internet: this network, the private ranges, the shared range tailnets and
 * carrier NAT use, loopback, link-local, the protocol assignments, the benchmarking range, and multicast with the
 * reserved range above it. Written so no two touch, so nft keeps them as written.
 */
export const NOT_PUBLIC: readonly string[] = [
  '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16', '172.16.0.0/12',
  '192.0.0.0/24', '192.168.0.0/16', '198.18.0.0/15', '224.0.0.0/3',
]
