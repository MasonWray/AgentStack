# Is Mason using this PC? Prints the seconds since the last key press or mouse move.
# Exit 0: nobody has touched it for the given time, so a game window may open. Exit 1: someone has.
# Input sent by a script counts too, so check before you start sending any.
param([int]$Seconds = 900)
Add-Type -Namespace Win32 -Name Idle -MemberDefinition @'
[StructLayout(LayoutKind.Sequential)] public struct Info { public uint Size; public uint Time; }
[DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref Info info);
[DllImport("kernel32.dll")] public static extern uint GetTickCount();
'@
$info = New-Object Win32.Idle+Info
$info.Size = [Runtime.InteropServices.Marshal]::SizeOf($info)
if (-not [Win32.Idle]::GetLastInputInfo([ref]$info)) { 'Could not tell. Treat the PC as in use.'; exit 1 }
# The clock wraps after 49 days, so subtract as 64-bit and wrap back.
$idle = [math]::Floor((([int64][Win32.Idle]::GetTickCount() - [int64]$info.Time + 4294967296) % 4294967296) / 1000)
if ($idle -ge $Seconds) { "Free: untouched for $idle seconds."; exit 0 }
"In use: touched $idle seconds ago, and $Seconds are needed."; exit 1
