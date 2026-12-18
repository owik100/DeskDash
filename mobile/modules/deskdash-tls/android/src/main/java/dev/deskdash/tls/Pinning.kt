package dev.deskdash.tls

import com.facebook.react.modules.network.OkHttpClientProvider
import com.facebook.react.modules.websocket.WebSocketModule
import java.net.InetSocketAddress
import java.net.Socket
import java.security.KeyStore
import java.security.MessageDigest
import java.security.cert.Certificate
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import java.util.concurrent.ConcurrentHashMap
import javax.net.ssl.HostnameVerifier
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLEngine
import javax.net.ssl.SSLSession
import javax.net.ssl.SSLSocket
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509ExtendedTrustManager
import javax.net.ssl.X509TrustManager
import okhttp3.OkHttpClient

/**
 * The phone's trust in DeskDash on the computer. Its certificate is its own (self-signed, made by the server), so
 * no authority vouches for it: the app accepts it only when its SHA-256 is pinned, from the pairing QR code or
 * proved by the server for a code typed by hand. Any other certificate has to pass Android's usual checks (a public
 * authority and the host name), which a computer in a home network can't pass for its address.
 *
 * Every HTTP client of React Native is built with this (pinned): fetch and XMLHttpRequest (SignalR's negotiation, the API),
 * WebSocket (SignalR's connection) and Fresco (pictures: the covers). It is installed when the app starts, before
 * React Native makes its clients; the pins come from JavaScript (setPins) before the first connection.
 */
internal object Pinning {
  @Volatile
  private var pins: Set<String> = emptySet()

  /** "host:port" to the SHA-256 of the certificate refused there, since the pins were last set. */
  private val rejected = ConcurrentHashMap<String, String>()

  private val trustManager: X509TrustManager by lazy { PinnedTrustManager(systemTrustManager()) }

  private val socketFactory by lazy {
    SSLContext.getInstance("TLS").apply { init(null, arrayOf(trustManager), null) }.socketFactory
  }

  /** A pinned certificate stands for its server whatever the address (the computer has no name to check). */
  private val hostnameVerifier = HostnameVerifier { host, session ->
    isPinned(leafOf(session)) || HttpsURLConnection.getDefaultHostnameVerifier().verify(host, session)
  }

  fun install() {
    OkHttpClientProvider.setOkHttpClientFactory { pinned(OkHttpClientProvider.createClientBuilder()).build() }
    // WebSocket builds on the client above already; this keeps it pinned should that change.
    WebSocketModule.setCustomClientBuilder { builder -> pinned(builder) }
  }

  fun pinned(builder: OkHttpClient.Builder): OkHttpClient.Builder =
    builder.sslSocketFactory(socketFactory, trustManager).hostnameVerifier(hostnameVerifier)

  fun setPins(fingerprints: Collection<String>) {
    pins = fingerprints.map { it.lowercase() }.toSet()
    rejected.clear()
  }

  fun rejectedAt(host: String, port: Int): String? = rejected[endpoint(host, port)]

  fun reject(host: String?, port: Int, fingerprint: String) {
    if (host != null) rejected[endpoint(host, port)] = fingerprint
  }

  fun isPinned(certificate: Certificate?): Boolean = certificate != null && fingerprintOf(certificate) in pins

  fun fingerprintOf(certificate: Certificate): String =
    MessageDigest.getInstance("SHA-256").digest(certificate.encoded).joinToString("") { "%02x".format(it) }

  /**
   * The SHA-256 of the certificate a server shows, read without trusting it: for pairing by hand, where the server
   * then has to prove, with the code the user typed, that it is the computer showing that code. Only the handshake
   * happens here; nothing is sent over this connection.
   */
  fun readFingerprint(host: String, port: Int, timeoutMs: Int): String {
    val readOnly = SSLContext.getInstance("TLS").apply { init(null, arrayOf(ReadOnlyTrustManager), null) }
    return Socket().use { raw ->
      raw.connect(InetSocketAddress(host, port), timeoutMs)
      raw.soTimeout = timeoutMs
      (readOnly.socketFactory.createSocket(raw, host, port, true) as SSLSocket).use { tls ->
        tls.startHandshake()
        fingerprintOf(tls.session.peerCertificates.first())
      }
    }
  }

  private fun leafOf(session: SSLSession?): Certificate? =
    try {
      session?.peerCertificates?.firstOrNull()
    } catch (_: Exception) {
      null
    }

  private fun endpoint(host: String, port: Int) = "${host.lowercase().trim('[', ']')}:$port"

  private fun systemTrustManager(): X509TrustManager {
    val factory = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
    factory.init(null as KeyStore?)
    return factory.trustManagers.filterIsInstance<X509TrustManager>().first()
  }
}

/** Pinned certificates pass; any other goes to Android's own checks, and a refused one is remembered. */
private class PinnedTrustManager(private val system: X509TrustManager) : X509ExtendedTrustManager() {
  override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) =
    verify(chain, null, 0) { system.checkServerTrusted(chain, authType) }

  override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String, socket: Socket?) {
    val host = (socket as? SSLSocket)?.handshakeSession?.peerHost ?: socket?.inetAddress?.hostAddress
    verify(chain, host, socket?.port ?: 0) {
      if (system is X509ExtendedTrustManager) system.checkServerTrusted(chain, authType, socket) else system.checkServerTrusted(chain, authType)
    }
  }

  override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String, engine: SSLEngine?) =
    verify(chain, engine?.peerHost, engine?.peerPort ?: 0) {
      if (system is X509ExtendedTrustManager) system.checkServerTrusted(chain, authType, engine) else system.checkServerTrusted(chain, authType)
    }

  override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String) = system.checkClientTrusted(chain, authType)

  override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String, socket: Socket?) =
    system.checkClientTrusted(chain, authType)

  override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String, engine: SSLEngine?) =
    system.checkClientTrusted(chain, authType)

  override fun getAcceptedIssuers(): Array<X509Certificate> = system.acceptedIssuers

  private inline fun verify(chain: Array<X509Certificate>, host: String?, port: Int, systemCheck: () -> Unit) {
    val leaf = chain.firstOrNull() ?: throw CertificateException("The server showed no certificate.")
    if (Pinning.isPinned(leaf)) return
    try {
      systemCheck()
    } catch (e: CertificateException) {
      Pinning.reject(host, port, Pinning.fingerprintOf(leaf))
      throw e
    }
  }
}

/** Accepts any certificate: only for reading one (Pinning.readFingerprint), never for sending anything. */
private object ReadOnlyTrustManager : X509TrustManager {
  override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) = Unit

  override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String): Unit =
    throw CertificateException("Not for clients.")

  override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
}
