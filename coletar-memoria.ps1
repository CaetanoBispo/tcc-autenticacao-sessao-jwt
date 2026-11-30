param(
  [string]$Nome = "teste",
  [int]$Intervalo = 2
)

New-Item -ItemType Directory -Force -Path resultados | Out-Null
$arquivo = "resultados\memoria-$Nome.csv"
"timestamp,container,mem_usage,cpu_percent" | Out-File -FilePath $arquivo -Encoding utf8

Write-Host "Gravando em $arquivo (a cada $Intervalo s). Aperte Ctrl+C para parar."

while ($true) {
  $hora = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
  docker stats --no-stream --format "{{.Name}},{{.MemUsage}},{{.CPUPerc}}" | ForEach-Object {
    "$hora,$_" | Out-File -FilePath $arquivo -Append -Encoding utf8
  }
  Start-Sleep -Seconds $Intervalo
}