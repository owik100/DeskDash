using DeskDash.Core.Platform;

namespace DeskDash.Server.Transports.SignalR;

/// <summary>One step of the hub's Mouse: { "do": "move", "x": 4, "y": -2 } or { "do": "press", "button": "left" }.</summary>
public sealed record MouseStepDto(string? Do, int X = 0, int Y = 0, string? Button = null)
{
    /// <summary>Null when it is none.</summary>
    public MouseStep? Read()
    {
        MouseStepKind? kind = Do switch
        {
            "move" => MouseStepKind.Move,
            "scroll" => MouseStepKind.Scroll,
            "press" => MouseStepKind.Press,
            "release" => MouseStepKind.Release,
            _ => null,
        };
        if (kind is MouseStepKind.Move or MouseStepKind.Scroll)
        {
            return new MouseStep(kind.Value, X, Y);
        }

        MouseButton? button = Button switch
        {
            "left" => MouseButton.Left,
            "right" => MouseButton.Right,
            "middle" => MouseButton.Middle,
            _ => null,
        };
        return kind is { } press && button is { } which ? new MouseStep(press, Button: which) : null;
    }
}
