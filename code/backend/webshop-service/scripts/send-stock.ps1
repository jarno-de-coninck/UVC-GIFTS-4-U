<#
.SYNOPSIS
  Sends a stock.level_changed event to RabbitMQ, as the warehouse would, to test the webshop's stock by hand.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File code\backend\webshop-service\scripts\send-stock.ps1 TSH-BLK-L-001 10
#>
param(
  # A SKU from the fixed list, for example MUG-WHT-330ML-001.
  [Parameter(Mandatory = $true)][string]$Sku,
  # The available stock; 0 makes the product out of stock.
  [Parameter(Mandatory = $true)][int]$Available,
  # The RabbitMQ management API. 127.0.0.1 instead of localhost, which can hang on IPv6 with Docker Desktop.
  [string]$RabbitUrl = 'http://127.0.0.1:15672'
)

$event = @{
  event_id       = [guid]::NewGuid().ToString()
  event_type     = 'stock.level_changed'
  event_version  = 1
  occurred_at    = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ', [Globalization.CultureInfo]::InvariantCulture)
  producer       = 'WAREHOUSE'
  correlation_id = [guid]::NewGuid().ToString()
  data           = @{
    sku                  = $Sku
    product_name         = 'Test'
    quantity_on_hand     = $Available
    quantity_reserved    = 0
    quantity_available   = $Available
    reorder_point        = 10
    physical_store_stock = 0
    quantity_delta       = $Available
  }
} | ConvertTo-Json -Compress

$body = @{
  properties       = @{ content_type = 'application/json' }
  routing_key      = 'stock.level_changed'
  payload          = $event
  payload_encoding = 'string'
} | ConvertTo-Json -Compress

$auth = 'Basic ' + [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes('guest:guest'))
$result = Invoke-RestMethod -Method Post -Uri "$RabbitUrl/api/exchanges/%2F/gifts4u.events/publish" `
  -Headers @{ Authorization = $auth } -ContentType 'application/json' -Body $body
"$Sku -> $Available available, routed: $($result.routed)"
