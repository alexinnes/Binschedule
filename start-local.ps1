$ErrorActionPreference = "Stop"

function Test-LocalPort {
	param([int]$Port)

	$client = [System.Net.Sockets.TcpClient]::new()
	try {
		$client.Connect("127.0.0.1", $Port)
		return $true
	}
	catch [System.Net.Sockets.SocketException] {
		return $false
	}
	finally {
		$client.Dispose()
	}
}

$npx = Get-Command npx.cmd -ErrorAction Stop
if (-not (Test-Path (Join-Path $PSScriptRoot "api\node_modules\@azure\storage-blob\package.json"))) {
	throw "API dependencies are missing. Run 'npm install --no-package-lock' inside the api directory."
}

foreach ($port in @(4280, 7071, 10000, 10001, 10002)) {
	if (Test-LocalPort $port) {
		throw "Port $port is already in use. Stop the existing local service before starting this script."
	}
}

$azuriteCommand = 'npx --yes azurite --silent --skipApiVersionCheck --location "%TEMP%\binschedule-azurite"'
Start-Process -FilePath $env:ComSpec -ArgumentList "/k", $azuriteCommand
Write-Host "Starting Azurite in a separate window..."

$deadline = (Get-Date).AddSeconds(120)
while (-not (Test-LocalPort 10000)) {
	if ((Get-Date) -ge $deadline) {
		throw "Azurite did not start within 120 seconds. Check its window for errors and close it before retrying."
	}
	Start-Sleep -Seconds 1
}

$previousWorkerRuntime = $env:FUNCTIONS_WORKER_RUNTIME
$previousWebJobsStorage = $env:AzureWebJobsStorage
$previousScheduleStorage = $env:SCHEDULE_STORAGE_CONNECTION
Push-Location $PSScriptRoot
try {
	$env:FUNCTIONS_WORKER_RUNTIME = "node"
	$env:AzureWebJobsStorage = "UseDevelopmentStorage=true"
	$env:SCHEDULE_STORAGE_CONNECTION = "UseDevelopmentStorage=true"

	Write-Host "Starting the site at http://localhost:4280"
	Write-Host "Press Ctrl+C to stop the site, then close the Azurite window."
	& $npx.Source --yes "@azure/static-web-apps-cli" start . --api-location .\api
	if ($LASTEXITCODE -ne 0) {
		throw "Static Web Apps CLI exited with code $LASTEXITCODE. Check the output above."
	}
}
finally {
	$env:FUNCTIONS_WORKER_RUNTIME = $previousWorkerRuntime
	$env:AzureWebJobsStorage = $previousWebJobsStorage
	$env:SCHEDULE_STORAGE_CONNECTION = $previousScheduleStorage
	Pop-Location
	Write-Host "Close the Azurite window when you have finished testing."
}
