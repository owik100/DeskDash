using DeskDash.Core.Platform;

namespace DeskDash.Platform.Fake;

/// <summary>A Twitch account that is connected once <see cref="Confirm"/> says so; nothing is asked on the internet.</summary>
public sealed class FakeTwitchAccount : ITwitchAccount
{
    private Action? _connected;

    public TwitchState State { get; private set; } = new(false);

    public Task<TwitchState> ConnectAsync(Action connected, CancellationToken cancellationToken)
    {
        _connected = connected;
        State = State with { Code = new TwitchCode("ABCDEFGH", new Uri("https://www.twitch.tv/activate?device-code=ABCDEFGH")) };
        return Task.FromResult(State);
    }

    public Task DisconnectAsync(CancellationToken cancellationToken)
    {
        State = new TwitchState(false);
        return Task.CompletedTask;
    }

    /// <summary>The user confirms the code.</summary>
    public void Confirm()
    {
        State = new TwitchState(true);
        _connected?.Invoke();
    }
}
