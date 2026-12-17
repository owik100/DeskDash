using System.Runtime.InteropServices;
using Windows.Foundation;
using Windows.Graphics.Imaging;
using Windows.Storage.Streams;

namespace DeskDash.Platform.Windows.Media;

/// <summary>A cover's pixels, made small, for <see cref="Core.Platform.CoverColor"/>: Windows' own image decoders.</summary>
public static class CoverPixels
{
    /// <summary>The side of the small picture: enough for the main color, a few ms to make.</summary>
    public const uint Size = 24;

    /// <summary>A decoder that does not answer gives no color; it must not hold the provider up.</summary>
    private static readonly TimeSpan CallTimeout = TimeSpan.FromSeconds(2);

    /// <summary>
    /// The image at <see cref="Size"/> × <see cref="Size"/> as RGBA bytes (row by row), or null when Windows cannot
    /// read it (a broken or unknown image).
    /// </summary>
    public static byte[]? Read(byte[] image)
    {
        try
        {
            using var stream = new InMemoryRandomAccessStream();
            using (var writer = new DataWriter(stream))
            {
                writer.WriteBytes(image);
                Wait(writer.StoreAsync());
                writer.DetachStream();
            }

            stream.Seek(0);
            var decoder = Wait(BitmapDecoder.CreateAsync(stream));
            var transform = new BitmapTransform
            {
                ScaledWidth = Size,
                ScaledHeight = Size,
                InterpolationMode = BitmapInterpolationMode.Fant,
            };
            var data = Wait(decoder.GetPixelDataAsync(
                BitmapPixelFormat.Rgba8,
                BitmapAlphaMode.Straight,
                transform,
                ExifOrientationMode.IgnoreExifOrientation,
                ColorManagementMode.DoNotColorManage));
            return data.DetachPixelData();
        }
        catch (Exception e) when (e is COMException or ArgumentException or TimeoutException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    private static T Wait<T>(IAsyncOperation<T> operation)
    {
        try
        {
            return operation.AsTask().WaitAsync(CallTimeout).GetAwaiter().GetResult();
        }
        catch (TimeoutException)
        {
            operation.Cancel();
            throw;
        }
    }
}
