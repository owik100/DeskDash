package dev.deskdash.tls

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.security.SecureRandom

/** The pinning for JavaScript: mobile/modules/deskdash-tls/index.ts. */
class DeskdashTlsModule : Module() {
  private val random = SecureRandom()

  override fun definition() = ModuleDefinition {
    Name("DeskdashTls")

    /** The SHA-256 fingerprints (hex) of the certificates to trust: the paired computers'. */
    Function("setPins") { fingerprints: List<String> -> Pinning.setPins(fingerprints) }

    /** The fingerprint of a certificate refused at host:port since the pins were set, or null. */
    Function("rejectedFingerprint") { host: String, port: Int -> Pinning.rejectedAt(host, port) }

    /** Random bytes as lowercase hex, from the system's secure source. */
    Function("randomHex") { bytes: Int ->
      ByteArray(bytes.coerceIn(1, 64)).also(random::nextBytes).joinToString("") { "%02x".format(it) }
    }

    /** The fingerprint of the certificate host:port shows, read without trusting it (runs off the main thread). */
    AsyncFunction("fingerprintOf") { host: String, port: Int -> Pinning.readFingerprint(host, port, 5000) }
  }
}
