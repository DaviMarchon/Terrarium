# Contrato ESP32 ⇄ nuvem

O ESP32 **envia** leituras para uma tabela no Supabase; o site **lê** a mesma tabela.
Os dois nunca conversam diretamente.

## Envio (ESP32)

`POST {SUPABASE_URL}/rest/v1/readings`

Cabeçalhos:

| Cabeçalho | Valor |
|-----------|-------|
| `apikey` | chave **secreta** (`sb_secret_...`) |
| `Content-Type` | `application/json` |
| `Prefer` | `return=minimal` |

Corpo (JSON):

```json
{
  "device_id": "estufa-1",
  "temperature": 25.3,
  "air_humidity": 61,
  "soil_moisture": 44,
  "luminosity": 310,
  "wifi_rssi": -67,
  "uptime_sec": 3600
}
```

- Resposta de sucesso: **HTTP 201**.
- Sensor com falha: envie `null` naquele campo (o site mostra "Falha no sensor").
- `wifi_rssi` e `uptime_sec` são opcionais. O horário (`created_at`) é gravado pelo servidor.
- `device_id` deve ser igual ao `deviceId` do `config.js`.
- Intervalo sugerido: 15 s. O site avisa "estufa parou de enviar dados" após 90 s sem leitura.

## Leitura (site)

`GET {SUPABASE_URL}/rest/v1/readings?select=...&device_id=eq.estufa-1&order=created_at.desc&limit=60`

Cabeçalho `apikey` com a chave **pública** (`sb_publishable_...`). A regra de segurança (RLS) do
`supabase.sql` só permite `select` para essa chave.

## Erros comuns

| Código | Causa |
|--------|-------|
| 401 / 403 | chave errada, ou chave pública tentando escrever |
| 404 | tabela não criada — rode o `supabase.sql` |
| 400 | nome de campo diferente do JSON acima |
