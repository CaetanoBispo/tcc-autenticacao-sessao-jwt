
param(
    [ValidateSet("Sessao", "JWT")]
    [string]$Mecanismo = "Sessao",

    [ValidateRange(1, 10000)]
    [int]$Quantidade = 2,

    [ValidateRange(1, 10000)]
    [int]$InicioId = 1,

    [ValidateRange(0, 5000)]
    [int]$PausaMs = 20
)

$ErrorActionPreference = "Stop"

$base = "http://localhost:3000"

$fimId = $InicioId + $Quantidade - 1

if ($fimId -gt 10000) {
    throw "O ultimo ID nao pode ultrapassar 10000."
}

New-Item -ItemType Directory -Force -Path "resultados" |
    Out-Null

Write-Host "Iniciando geracao de usuarios de teste"
Write-Host "Mecanismo: $Mecanismo"
Write-Host "Quantidade: $Quantidade"
Write-Host "IDs: $InicioId ate $fimId"

$gerados = 0
$cronometro = [System.Diagnostics.Stopwatch]::StartNew()

for ($id = $InicioId; $id -le $fimId; $id++) {

    $body = @{
        usuarioTesteId = $id
    } | ConvertTo-Json -Compress

    try {
        if ($Mecanismo -eq "Sessao") {

            # Um gerenciador independente para cada sessao
            $jar = New-Object Microsoft.PowerShell.Commands.WebRequestSession

            Invoke-RestMethod `
                -Method Post `
                -Uri "$base/session/login" `
                -ContentType "application/json" `
                -Body $body `
                -WebSession $jar `
                -TimeoutSec 20 | Out-Null

            $cookie = $jar.Cookies.GetCookies(
                [uri]"$base/session/profile"
            )["connect.sid"]

            if ($null -eq $cookie) {
                throw "Cookie nao recebido"
            }

        } else {

            $resposta = Invoke-RestMethod `
                -Method Post `
                -Uri "$base/jwt/login" `
                -ContentType "application/json" `
                -Body $body `
                -TimeoutSec 20

            if (-not $resposta.token) {
                throw "Token JWT nao recebido"
            }
        }

        $gerados++

    } catch {
        throw "Falha no usuario ID ${id}: $($_.Exception.Message)"
    }

    if ($gerados % 250 -eq 0) {
        Write-Host "$gerados usuarios preparados"
    }

    if ($PausaMs -gt 0) {
        Start-Sleep -Milliseconds $PausaMs
    }
}

$cronometro.Stop()

$registro = [PSCustomObject]@{
    timestamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    mecanismo = $Mecanismo
    inicio_id = $InicioId
    fim_id = $fimId
    quantidade = $gerados
    duracao_segundos = [math]::Round(
        $cronometro.Elapsed.TotalSeconds, 2
    )
}

$registro | Export-Csv `
    -Path "resultados\geracao-usuarios.csv" `
    -NoTypeInformation `
    -Encoding UTF8 `
    -Append

Write-Host ""
Write-Host "Geracao concluida!"
$registro | Format-List
