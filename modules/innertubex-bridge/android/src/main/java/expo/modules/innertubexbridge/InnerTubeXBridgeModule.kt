package expo.modules.innertubexbridge

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean

class InnerTubeXBridgeModule : Module() {

  private data class ClientSpec(
    val name: String,
    val clientJson: JSONObject,
    val userAgent: String?,
    val clientNameId: String,
    val clientVersion: String,
  )

  private data class ActiveRequest(
    val cancelled: AtomicBoolean = AtomicBoolean(false),
    @Volatile var connection: HttpURLConnection? = null,
  ) {
    fun cancel() {
      cancelled.set(true)
      try {
        connection?.disconnect()
      } catch (_: Exception) {
      }
    }
  }

  private val activeRequests = ConcurrentHashMap<String, ActiveRequest>()
  @Volatile private var cachedVisitorData: String? = null
  @Volatile private var visitorDataExpiresAt: Long = 0L

  private fun getOrMintVisitorData(req: ActiveRequest): String? {
    val now = System.currentTimeMillis()
    val existing = cachedVisitorData
    if (!existing.isNullOrEmpty() && now < visitorDataExpiresAt) return existing
    if (req.cancelled.get()) return null
    var conn: HttpURLConnection? = null
    return try {
      conn = (URL("https://www.youtube.com/youtubei/v1/visitor_id?prettyPrint=false")
        .openConnection() as HttpURLConnection).apply {
        requestMethod = "POST"
        connectTimeout = 2500
        readTimeout = 2500
        doOutput = true
        setRequestProperty("Content-Type", "application/json")
      }
      req.connection = conn
      val payload = JSONObject().put(
        "context",
        JSONObject().put(
          "client",
          JSONObject().apply {
            put("clientName", "WEB_REMIX")
            put("clientVersion", "1.20241201.01.00")
            put("hl", "en")
            put("gl", "IN")
          },
        ),
      )
      OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { it.write(payload.toString()) }
      if (conn.responseCode !in 200..299) return null
      val body = BufferedReader(InputStreamReader(conn.inputStream, Charsets.UTF_8)).use { it.readText() }
      val visitor = JSONObject(body).optJSONObject("responseContext")?.optString("visitorData")
      if (!visitor.isNullOrEmpty()) {
        cachedVisitorData = visitor
        visitorDataExpiresAt = now + 3_600_000L
        visitor
      } else {
        null
      }
    } catch (_: Exception) {
      null
    } finally {
      try { conn?.disconnect() } catch (_: Exception) {}
    }
  }

  private val clients = listOf(
    ClientSpec(
      name = "VISIONOS",
      clientJson = JSONObject().apply {
        put("clientName", "VISIONOS")
        put("clientVersion", "0.1")
        put("osName", "visionOS")
        put("osVersion", "1.0")
      },
      userAgent = null,
      clientNameId = "101",
      clientVersion = "0.1",
    ),
    ClientSpec(
      name = "ANDROID_VR",
      clientJson = JSONObject().apply {
        put("clientName", "ANDROID_VR")
        put("clientVersion", "1.60.19")
        put("androidSdkVersion", 33)
      },
      userAgent = "com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 13; en_US; Quest 3; Build/SQ3A.220605.009.A1) gzip",
      clientNameId = "28",
      clientVersion = "1.60.19",
    ),
    ClientSpec(
      name = "IOS",
      clientJson = JSONObject().apply {
        put("clientName", "IOS")
        put("clientVersion", "19.45.4")
      },
      userAgent = "com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU iOS 18_1_0 like Mac OS X;)",
      clientNameId = "5",
      clientVersion = "19.45.4",
    ),
    ClientSpec(
      name = "TVHTML5_SIMPLY_EMBEDDED_PLAYER",
      clientJson = JSONObject().apply {
        put("clientName", "TVHTML5_SIMPLY_EMBEDDED_PLAYER")
        put("clientVersion", "2.0")
      },
      userAgent = null,
      clientNameId = "85",
      clientVersion = "2.0",
    ),
  )

  override fun definition() = ModuleDefinition {
    Name("InnerTubeXBridge")

    AsyncFunction("getStatus") {
      mapOf(
        "available" to true,
        "platform" to "android",
        "bridge" to "expo-modules-kotlin",
        "activeRequests" to activeRequests.size,
        "clients" to clients.map { it.name },
      )
    }

    AsyncFunction("search") { query: String, limit: Int, requestId: String ->
      val trimmed = query.trim()
      if (trimmed.isEmpty()) return@AsyncFunction emptyList<Map<String, Any>>()

      val req = ActiveRequest()
      activeRequests[requestId] = req
      try {
        searchInnerTube(trimmed, limit.coerceIn(1, 30), req)
      } finally {
        activeRequests.remove(requestId)
      }
    }

    AsyncFunction("resolveStream") { videoId: String, requestId: String ->
      val cleanId = videoId.removePrefix("yt:").trim()
      if (cleanId.isEmpty()) return@AsyncFunction null

      val req = ActiveRequest()
      activeRequests[requestId] = req
      try {
        resolveFromYouTube(cleanId, req)
      } finally {
        activeRequests.remove(requestId)
      }
    }

    Function("cancelRequest") { requestId: String ->
      val req = activeRequests.remove(requestId)
      req?.cancel()
      req != null
    }

    Function("cancelAll") {
      val keys = activeRequests.keys().toList()
      for (k in keys) {
        activeRequests.remove(k)?.cancel()
      }
      keys.size
    }
  }

  private fun searchInnerTube(
    query: String,
    limit: Int,
    req: ActiveRequest,
  ): List<Map<String, Any>> {
    if (req.cancelled.get()) return emptyList()
    val conn = (URL("https://www.youtube.com/youtubei/v1/search?prettyPrint=false")
      .openConnection() as HttpURLConnection).apply {
      requestMethod = "POST"
      connectTimeout = 4500
      readTimeout = 4500
      doOutput = true
      setRequestProperty("Content-Type", "application/json")
      setRequestProperty(
        "User-Agent",
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
      )
    }
    req.connection = conn
    return try {
      val payload = JSONObject().apply {
        put(
          "context",
          JSONObject().put(
            "client",
            JSONObject().apply {
              put("clientName", "WEB")
              put("clientVersion", "2.20241126.01.00")
              put("hl", "en")
              put("gl", "IN")
            },
          ),
        )
        put("query", query)
      }
      OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { it.write(payload.toString()) }
      if (req.cancelled.get() || conn.responseCode !in 200..299) return emptyList()
      val body = BufferedReader(InputStreamReader(conn.inputStream, Charsets.UTF_8)).use { it.readText() }
      val root = JSONObject(body)
      val results = mutableListOf<Map<String, Any>>()
      val seen = mutableSetOf<String>()
      collectVideoRenderers(root, results, seen, limit)
      results
    } catch (_: Exception) {
      emptyList()
    } finally {
      try {
        conn.disconnect()
      } catch (_: Exception) {
      }
    }
  }

  private fun collectVideoRenderers(
    node: Any?,
    out: MutableList<Map<String, Any>>,
    seen: MutableSet<String>,
    limit: Int,
  ) {
    if (out.size >= limit || node == null) return
    when (node) {
      is JSONArray -> {
        for (i in 0 until node.length()) {
          if (out.size >= limit) break
          collectVideoRenderers(node.opt(i), out, seen, limit)
        }
      }
      is JSONObject -> {
        val vr = node.optJSONObject("videoRenderer")
        if (vr != null) {
          val id = vr.optString("videoId")
          val title = runsText(vr.optJSONObject("title")).trim()
          val byline = (
            runsText(vr.optJSONObject("ownerText"))
              .ifEmpty { runsText(vr.optJSONObject("shortBylineText")) }
              .ifEmpty { "YouTube" }
            ).replace(Regex("\\s*-\\s*Topic$", RegexOption.IGNORE_CASE), "").trim()
          val durationSec = parseDurationSec(runsText(vr.optJSONObject("lengthText")))
          val thumbs = vr.optJSONObject("thumbnail")?.optJSONArray("thumbnails")
          val artwork = if (thumbs != null && thumbs.length() > 0) {
            thumbs.optJSONObject(thumbs.length() - 1)?.optString("url") ?: ""
          } else {
            "https://i.ytimg.com/vi/$id/hqdefault.jpg"
          }
          if (id.isNotEmpty() && title.isNotEmpty() && durationSec > 0 && seen.add(id)) {
            out.add(
              mapOf(
                "id" to "yt:$id",
                "title" to title,
                "artist" to byline,
                "album" to "",
                "duration" to durationSec,
                "artwork" to artwork,
              ),
            )
          }
        }
        val keys = node.keys()
        while (keys.hasNext() && out.size < limit) {
          collectVideoRenderers(node.opt(keys.next()), out, seen, limit)
        }
      }
    }
  }

  private fun runsText(node: JSONObject?): String {
    if (node == null) return ""
    val simple = node.optString("simpleText")
    if (simple.isNotEmpty()) return simple
    val runs = node.optJSONArray("runs") ?: return ""
    val sb = StringBuilder()
    for (i in 0 until runs.length()) {
      sb.append(runs.optJSONObject(i)?.optString("text") ?: "")
    }
    return sb.toString()
  }

  private fun parseDurationSec(raw: String): Int {
    val parts = raw.trim().split(":").mapNotNull { it.toIntOrNull() }
    return when (parts.size) {
      2 -> parts[0] * 60 + parts[1]
      3 -> parts[0] * 3600 + parts[1] * 60 + parts[2]
      else -> 0
    }
  }

  private fun resolveFromYouTube(videoId: String, req: ActiveRequest): Map<String, Any>? {
    val visitorData = getOrMintVisitorData(req)
    for (spec in clients) {
      if (req.cancelled.get()) return null
      var conn: HttpURLConnection? = null
      try {
        conn = (URL("https://www.youtube.com/youtubei/v1/player?prettyPrint=false")
          .openConnection() as HttpURLConnection).apply {
          requestMethod = "POST"
          connectTimeout = 3500
          readTimeout = 3500
          doOutput = true
          setRequestProperty("Content-Type", "application/json")
          setRequestProperty("X-YouTube-Client-Name", spec.clientNameId)
          setRequestProperty("X-YouTube-Client-Version", spec.clientVersion)
          if (!visitorData.isNullOrEmpty()) {
            setRequestProperty("X-Goog-Visitor-Id", visitorData)
          }
          if (spec.userAgent != null) {
            setRequestProperty("User-Agent", spec.userAgent)
          }
        }
        req.connection = conn

        val clientPayload = JSONObject(spec.clientJson.toString())
        if (!visitorData.isNullOrEmpty()) {
          clientPayload.put("visitorData", visitorData)
        }
        val payload = JSONObject().apply {
          put("videoId", videoId)
          put("context", JSONObject().put("client", clientPayload))
          put("contentCheckOk", true)
          put("racyOk", true)
        }
        OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { it.write(payload.toString()) }
        if (req.cancelled.get() || conn.responseCode !in 200..299) continue

        val body = BufferedReader(InputStreamReader(conn.inputStream, Charsets.UTF_8)).use { it.readText() }
        val root = JSONObject(body)
        val status = root.optJSONObject("playabilityStatus")?.optString("status")
        if (!status.isNullOrEmpty() && status != "OK") continue

        val streamingData = root.optJSONObject("streamingData") ?: continue
        val best = pickBestAudio(streamingData) ?: continue
        if (!isCompleteStream(best.first, req)) continue

        return mapOf(
          "url" to best.first,
          "mimeType" to best.second,
          "client" to spec.name,
        )
      } catch (_: Exception) {
        // try next client
      } finally {
        try {
          conn?.disconnect()
        } catch (_: Exception) {
        }
      }
    }
    return null
  }

  private fun isCompleteStream(url: String, req: ActiveRequest): Boolean {
    if (req.cancelled.get()) return false
    if (Regex("\\.m3u8($|\\?)|manifest|\\.mpd($|\\?)", RegexOption.IGNORE_CASE).containsMatchIn(url)) {
      return true
    }
    var conn: HttpURLConnection? = null
    return try {
      conn = (URL(url).openConnection() as HttpURLConnection).apply {
        requestMethod = "GET"
        connectTimeout = 2500
        readTimeout = 2500
        setRequestProperty("Range", "bytes=1048576-1049599")
      }
      req.connection = conn
      val code = conn.responseCode
      code == 206
    } catch (_: Exception) {
      // Do not falsely reject a valid VISIONOS URL on a slow network/probe timeout
      !req.cancelled.get()
    } finally {
      try {
        conn?.disconnect()
      } catch (_: Exception) {
      }
    }
  }

  private fun pickBestAudio(streamingData: JSONObject): Pair<String, String>? {
    var bestUrl: String? = null
    var bestMime = "audio/mp4"
    var bestBitrate = -1L

    val arrays = listOfNotNull(
      streamingData.optJSONArray("adaptiveFormats"),
      streamingData.optJSONArray("formats"),
    )
    for (arr in arrays) {
      for (i in 0 until arr.length()) {
        val fmt = arr.optJSONObject(i) ?: continue
        val mime = fmt.optString("mimeType")
        val url = fmt.optString("url")
        if (url.isEmpty() || !mime.contains("audio")) continue
        val bitrate = fmt.optLong("bitrate", 0L)
        if (bitrate > bestBitrate) {
          bestBitrate = bitrate
          bestUrl = url
          bestMime = mime
        }
      }
    }
    return bestUrl?.let { it to bestMime }
  }
}
