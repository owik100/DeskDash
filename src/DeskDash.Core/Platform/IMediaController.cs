namespace DeskDash.Core.Platform;

/// <summary>What plays now in the media session the system calls current (Windows' media flyout shows the same).</summary>
/// <param name="Title">Track or video title; empty when the app gives none.</param>
/// <param name="Artist">Artist, or the channel for a video; null when the app gives none.</param>
/// <param name="Album">Album; null when the app gives none.</param>
/// <param name="SourceId">The app's id as the system gives it, e.g. "Spotify.exe" or "MSEdge".</param>
/// <param name="SourceName">The app's name for people, e.g. "Spotify" or "Edge".</param>
/// <param name="Position">How far into the track; null when the app reports no timeline.</param>
/// <param name="Duration">The track's length; null when the app reports no timeline (or a length of zero).</param>
public sealed record MediaSession(
    string Title,
    string? Artist,
    string? Album,
    string SourceId,
    string SourceName,
    bool IsPlaying,
    bool CanPlayPause,
    bool CanPrevious,
    bool CanNext,
    TimeSpan? Position,
    TimeSpan? Duration);

/// <summary>The cover of the current track as the app gives it.</summary>
/// <param name="ContentType">"image/png" or "image/jpeg".</param>
public sealed record MediaArt(byte[] Bytes, string ContentType);

/// <summary>
/// Reads and controls the current media session. Expected failures (nothing playing, the app does not offer the
/// control) throw <see cref="PlatformException"/>.
/// </summary>
public interface IMediaController
{
    /// <summary>The current session, or null when nothing is playing or paused.</summary>
    MediaSession? GetCurrentSession();

    /// <summary>
    /// The cover of the current track, or null when it has none (yet: apps often set it a moment after the title).
    /// Returns the same instance until the cover changes, so callers can compare by reference.
    /// </summary>
    MediaArt? GetArt();

    /// <summary>Plays when paused, pauses when playing.</summary>
    void PlayPause();

    void Next();

    void Previous();
}
