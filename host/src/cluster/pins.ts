/**
 * The outside software a Site's cluster is made of, each fixed to the content this release was tested with
 * (docs/architecture/dependencies.md). Plain data with no imports: the test cluster's script reads this file directly
 * with Node.
 *
 * K3s is one download that carries its network plugin (flannel), its network policy controller (kube-router) and its
 * container runtime (containerd), and the air-gap archive carries the images it runs, so nothing it starts is fetched
 * by a tag. The checksums are the ones K3s publishes with the release, except the install script's, which is ours.
 */
export const K3S = {
  version: 'v1.37.4+k3s1',
  installScript: 'ed01f89fd977bf20ac1516bbebf8370bf3ddbaa55dac8aba610956a4c78cc00b',
  arm64: {
    binary: '01b36617b995c4f796072a711c52eb82631cb7340e0de07884b80ff6125118f0',
    images: '4aa44e292d7f1cc3b55d9f1973dee4112302915a43f65c336ed9ae3ca021120a',
  },
  amd64: {
    binary: 'ad6b0a993104a25431e33689048daa021c446e0dbe084da22ab3efe4cea65107',
    images: '9bd1081c012605c23abab108706f6b6e6a21901018c7525ae189893dbfe7dc08',
  },
} as const

/**
 * KubeVirt, which runs Computers' virtual machines. Its manifests are fixed by checksum. They name images by tag, so
 * the operator is given each image by its digest instead, under the setting it reads for it.
 */
export const KUBEVIRT = {
  version: 'v1.10.0',
  manifests: {
    'kubevirt-operator.yaml': 'ad36ebf8aab206c538e1746e9ac295cb7ac473489dc27b99a6225a17915e9bf2',
  },
  images: {
    VIRT_OPERATOR_IMAGE: 'quay.io/kubevirt/virt-operator:v1.10.0@sha256:37c1287ad094eed25c4c6cc78744c06dd9bf340f7301eb0d26bdf3c4c230b738',
    VIRT_API_IMAGE: 'quay.io/kubevirt/virt-api:v1.10.0@sha256:876171a8625f7f20c337aba14d4ee4275923d612674c776fa25db5bf75901d5b',
    VIRT_CONTROLLER_IMAGE: 'quay.io/kubevirt/virt-controller:v1.10.0@sha256:a3e588b9b88662153c29bc0c32f429b871880ff2a1aef6c01d83e69fc3d584ab',
    VIRT_HANDLER_IMAGE: 'quay.io/kubevirt/virt-handler:v1.10.0@sha256:1cc169b352ea09ad25824f633b955b2692a5a284c15e9689bf393992b1c6d199',
    VIRT_LAUNCHER_IMAGE: 'quay.io/kubevirt/virt-launcher:v1.10.0@sha256:e8ac130526a7ca76c93127cbe005e0c9d155361dfe3a16eaf8d3bb6fc8d659d1',
    VIRT_EXPORTPROXY_IMAGE: 'quay.io/kubevirt/virt-exportproxy:v1.10.0@sha256:ae0b9039f376cbb90445f20877a1a449b9dc5ffa7deeed3184a22e671e9c7fb2',
    VIRT_EXPORTSERVER_IMAGE: 'quay.io/kubevirt/virt-exportserver:v1.10.0@sha256:394de63c4abc2c1ad894e6c9dce4685918aa0e7f1575242b2727750a9a395a6a',
  },
} as const
