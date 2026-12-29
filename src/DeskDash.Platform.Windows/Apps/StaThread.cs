using System.Runtime.ExceptionServices;

namespace DeskDash.Platform.Windows.Apps;

/// <summary>Runs work of the Windows shell, which expects a single-threaded apartment, on a thread of its own.</summary>
internal static class StaThread
{
    public static T Run<T>(Func<T> work)
    {
        T result = default!;
        Run(() => { result = work(); }, Timeout.InfiniteTimeSpan);
        return result;
    }

    /// <summary>False when it is still not done after <paramref name="most"/>; it goes on by itself then.</summary>
    public static bool Run(Action work, TimeSpan most)
    {
        ExceptionDispatchInfo? problem = null;
        var thread = new Thread(() =>
        {
            try
            {
                work();
            }
            catch (Exception ex)
            {
                problem = ExceptionDispatchInfo.Capture(ex);
            }
        })
        {
            IsBackground = true,
            Name = "Windows shell",
        };
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        if (!thread.Join(most))
        {
            return false;
        }

        problem?.Throw();
        return true;
    }
}
