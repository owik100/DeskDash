using System.Collections.Concurrent;
using System.Net.WebSockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace DeskDash.Server.Tests.Platform
{
    /// <summary>What OBS' WebSocket server does, on a free port of this computer only.</summary>
    public sealed class FakeObsServer : IAsyncDisposable
    {
        private const string Salt = "lM1GncleQOaCu9lT1yeUZhFYnqhsLLP1G5lAGo3ixaI=";
        private const string Challenge = "+IxH4CnCiqpX1rM9scsNynZzbOe4KhDeYcTNS3PDaeY=";

        private readonly WebApplication _app;
        private WebSocket? _socket;
        private int _connections;

        private FakeObsServer(string? password)
        {
            Password = password;
            var builder = WebApplication.CreateSlimBuilder();
            builder.Logging.ClearProviders();
            builder.WebHost.UseUrls("http://127.0.0.1:0");
            _app = builder.Build();
            _app.UseWebSockets();
            _app.Run(async context =>
            {
                if (!context.WebSockets.IsWebSocketRequest)
                {
                    context.Response.StatusCode = 400;
                    return;
                }

                using var socket = await context.WebSockets.AcceptWebSocketAsync("obswebsocket.json");
                Interlocked.Increment(ref _connections);
                try
                {
                    await TalkAsync(socket);
                }
                catch (Exception ex) when (ex is WebSocketException or OperationCanceledException or IOException)
                {
                    // The other side let go.
                }

                Gone.TrySetResult();
            });
        }

        public string? Password { get; set; }

        public int Port => new Uri(_app.Urls.Single()).Port;

        /// <summary>How many times someone connected.</summary>
        public int Connections => _connections;

        /// <summary>The requests that came, "SetCurrentProgramScene {...}".</summary>
        public ConcurrentQueue<string> Asked { get; } = new();

        /// <summary>Answers by request type, or by type and input name ("GetInputMute Mic"); a number refuses with that code.</summary>
        public ConcurrentDictionary<string, object> Answers { get; } = new(new Dictionary<string, object>
        {
            ["GetStreamStatus"] = """{ "outputActive": false, "outputReconnecting": false, "outputDuration": 0 }""",
            ["GetRecordStatus"] = """{ "outputActive": true, "outputPaused": true, "outputDuration": 65999 }""",
            ["GetSceneList"] = """
                { "currentProgramSceneName": "Game", "scenes": [
                  { "sceneName": "Break", "sceneIndex": 0 }, { "sceneName": "Game", "sceneIndex": 1 }, { "sceneName": "Start", "sceneIndex": 2 } ] }
                """,
        });

        /// <summary>Done when a client that was let in is gone.</summary>
        public TaskCompletionSource Gone { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public static async Task<FakeObsServer> StartAsync(string? password = null)
        {
            var server = new FakeObsServer(password);
            await server._app.StartAsync();
            return server;
        }

        public Task SendEventAsync(string type) => SendAsync(_socket!, 5, new JsonObject { ["eventType"] = type, ["eventIntent"] = 1, ["eventData"] = new JsonObject() });

        /// <summary>The Kick button in OBS.</summary>
        public Task KickAsync() => _socket!.CloseOutputAsync((WebSocketCloseStatus)4011, "Kicked", CancellationToken.None);

        public async ValueTask DisposeAsync()
        {
            using var limit = new CancellationTokenSource(TimeSpan.FromMilliseconds(100));
            await _app.StopAsync(limit.Token);
            await _app.DisposeAsync();
        }

        private async Task TalkAsync(WebSocket socket)
        {
            var hello = new JsonObject { ["obsWebSocketVersion"] = "5.5.2", ["rpcVersion"] = 1 };
            if (Password is not null)
            {
                hello["authentication"] = new JsonObject { ["challenge"] = Challenge, ["salt"] = Salt };
            }

            await SendAsync(socket, 0, hello);
            if (await ReceiveAsync(socket) is not { } identify)
            {
                return;
            }

            if (Password is { } password && identify["d"]!["authentication"]?.GetValue<string>() != Hash(Hash(password + Salt) + Challenge))
            {
                await socket.CloseAsync((WebSocketCloseStatus)4009, "Authentication failed.", CancellationToken.None);
                return;
            }

            await SendAsync(socket, 2, new JsonObject { ["negotiatedRpcVersion"] = 1 });
            _socket = socket;
            while (await ReceiveAsync(socket) is { } message)
            {
                var request = message["d"]!;
                var type = request["requestType"]!.GetValue<string>();
                Asked.Enqueue(request["requestData"] is { } data ? $"{type} {data.ToJsonString()}" : type);
                var answer = Answers.GetValueOrDefault($"{type} {request["requestData"]?["inputName"]}") ?? Answers.GetValueOrDefault(type);
                var response = new JsonObject
                {
                    ["requestType"] = type,
                    ["requestId"] = request["requestId"]!.GetValue<string>(),
                    ["requestStatus"] = answer is int code
                        ? new JsonObject { ["result"] = false, ["code"] = code, ["comment"] = "No." }
                        : new JsonObject { ["result"] = true, ["code"] = 100 },
                };
                if (answer is string json)
                {
                    response["responseData"] = JsonNode.Parse(json);
                }

                await SendAsync(socket, 7, response);
            }
        }

        private static string Hash(string text) => Convert.ToBase64String(SHA256.HashData(Encoding.UTF8.GetBytes(text)));

        private static Task SendAsync(WebSocket socket, int op, JsonObject data) => socket.SendAsync(
            Encoding.UTF8.GetBytes(new JsonObject { ["op"] = op, ["d"] = data }.ToJsonString()), WebSocketMessageType.Text, true, CancellationToken.None);

        private static async Task<JsonNode?> ReceiveAsync(WebSocket socket)
        {
            var buffer = new byte[64 * 1024];
            var part = await socket.ReceiveAsync(buffer, CancellationToken.None);
            return part.MessageType == WebSocketMessageType.Close ? null : JsonNode.Parse(Encoding.UTF8.GetString(buffer, 0, part.Count));
        }
    }
}
