# Local Windows benchmark. Only the newly launched child belongs to this job.
# The server and 31 loopback peers run in the same process.
$ErrorActionPreference = 'Stop'
if (-not ('ClassroomMemoryBudget' -as [type])) {
  Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
public static class ClassroomMemoryBudget {
  [StructLayout(LayoutKind.Sequential)]
  struct Basic {
    public long ProcessTime, JobTime;
    public uint Flags;
    public UIntPtr Minimum, Maximum;
    public uint Active;
    public UIntPtr Affinity;
    public uint Priority, Scheduling;
  }
  [StructLayout(LayoutKind.Sequential)]
  struct Extended {
    public Basic Limits;
    public ulong Reads, Writes, Other, BytesIn, BytesOut, OtherBytes;
    public UIntPtr ProcessMemory, JobMemory, PeakProcess, PeakJob;
  }
  [DllImport("kernel32.dll", SetLastError=true)]
  static extern IntPtr CreateJobObject(IntPtr attributes, string name);
  [DllImport("kernel32.dll", SetLastError=true)]
  static extern bool SetInformationJobObject(IntPtr job, int kind, ref Extended info, int size);
  [DllImport("kernel32.dll", SetLastError=true)]
  static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
  [DllImport("kernel32.dll")]
  public static extern bool CloseHandle(IntPtr handle);
  public static IntPtr Limit(IntPtr child) {
    var info=new Extended();
    info.Limits.Flags=0x200; // JOB_OBJECT_LIMIT_JOB_MEMORY
    info.JobMemory=new UIntPtr(1073741824u);
    var job=CreateJobObject(IntPtr.Zero,null);
    if(job==IntPtr.Zero)throw new Win32Exception();
    if(!SetInformationJobObject(job,9,ref info,Marshal.SizeOf(info)) || !AssignProcessToJobObject(job,child)){
      var error=new Win32Exception();
      CloseHandle(job);
      throw error;
    }
    return job;
  }
}
'@
}
foreach ($level in 16,20) {
  $start = [Diagnostics.ProcessStartInfo]::new()
  $start.FileName = (Get-Command node -CommandType Application | Select-Object -First 1).Source
  $start.WorkingDirectory = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
  $start.CreateNoWindow = $true
  $start.UseShellExecute = $false
  $start.EnvironmentVariables['LOAD_LEVEL'] = [string]$level
  $start.EnvironmentVariables['LOAD_BUDGET'] = 'Windows Job Object 1024 MiB commit, Node old space 512 MiB'
  $start.RedirectStandardInput = $true
  $start.Arguments = '--max-old-space-size=512 -e "process.stdin.once(''data'',()=>{process.stdin.pause();import(''./tools/signature-v3-load.mjs'')})"'
  $child = [Diagnostics.Process]::Start($start)
  $job = [IntPtr]::Zero
  try {
    $job = [ClassroomMemoryBudget]::Limit($child.Handle)
    $child.StandardInput.WriteLine('start')
    $child.StandardInput.Close()
    $child.WaitForExit()
    if ($child.ExitCode -ne 0) { throw "Lv.$level failed ($($child.ExitCode))" }
  } finally {
    $child.StandardInput.Dispose()
    if ($job -ne [IntPtr]::Zero) { [void][ClassroomMemoryBudget]::CloseHandle($job) }
    $child.Dispose()
  }
}
