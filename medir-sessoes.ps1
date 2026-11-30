
param(
    [string]$Nome = "diagnostico"
)

$ErrorActionPreference = "Stop"

New-Item -ItemType Directory -Force -Path "resultados" |
    Out-Null

$arquivo = "resultados\memoria-sessoes.csv"

# Consulta memoria do container, em bytes
function Get-MemoriaContainer {
    param([string]$Servico)

    $valor = docker compose exec -T $Servico cat /sys/fs/cgroup/memory.current

    if ($LASTEXITCODE -ne 0) {
        throw "Falha ao consultar memoria do container: $Servico"
    }

    return [long](($valor | Select-Object -First 1).Trim())
}

# Memoria do processo Node.js
$api = Invoke-RestMethod -Uri "http://localhost:3000/debug/memory"

# Memoria dos containers
$memoriaApi = Get-MemoriaContainer "api"
$memoriaRedisContainer = Get-MemoriaContainer "redis"

# Memoria interna do Redis
$linhas = docker compose exec -T redis redis-cli INFO memory

if ($LASTEXITCODE -ne 0) {
    throw "Falha ao consultar INFO memory do Redis"
}

$redis = @{}

foreach ($linha in $linhas) {
    if ($linha -match '^([^:]+):(\d+)\s*$') {
        $redis[$Matches[1]] = [long]$Matches[2]
    }
}

$campos = @(
    "used_memory",
    "used_memory_rss",
    "used_memory_dataset"
)

foreach ($campo in $campos) {
    if (-not $redis.ContainsKey($campo)) {
        throw "Campo ausente no Redis: $campo"
    }
}

# Contagem das chaves de sessao
$chaves = @(
    docker compose exec -T redis redis-cli --scan --pattern 'sess:*' |
        Where-Object { $_ -match '^sess:' }
)

if ($LASTEXITCODE -ne 0) {
    throw "Falha ao contar as sessoes"
}

# Registro da medicao
$registro = [PSCustomObject]@{
    timestamp = (Get-Date -Format "yyyy-MM-dd HH:mm:ss")
    cenario = $Nome
    sessoes = $chaves.Count
    node_rss_mb = $api.rss_mb
    node_heap_used_mb = $api.heapUsed_mb
    api_container_bytes = $memoriaApi
    redis_container_bytes = $memoriaRedisContainer
    redis_used_bytes = $redis["used_memory"]
    redis_rss_bytes = $redis["used_memory_rss"]
    redis_dataset_bytes = $redis["used_memory_dataset"]
}

$registro | Export-Csv -Path $arquivo `
    -NoTypeInformation -Encoding UTF8 -Append

$registro | Format-List

Write-Host "Medicao salva em $arquivo"
