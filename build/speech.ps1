$ErrorActionPreference = 'Stop'
$base = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
$ref = "${env:ProgramFiles(x86)}\Reference Assemblies\Microsoft\Framework\.NETFramework\v4.8\Facades"
$winmd = Get-ChildItem -Path "${env:ProgramFiles(x86)}\Windows Kits\10\UnionMetadata\10.*\Windows.winmd" | Sort-Object FullName -Descending | Select-Object -First 1
if (-not $winmd) { throw "Windows 10/11 SDK required" }
& "$base\csc.exe" /nologo /optimize+ /target:exe /out:build\OrbitSpeech.exe "/r:$($winmd.FullName)" "/r:$ref\System.Runtime.dll" "/r:$base\System.Runtime.WindowsRuntime.dll" /r:System.Web.Extensions.dll build\Speech.cs
exit $LASTEXITCODE
