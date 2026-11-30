// Copie este arquivo para "secrets.h" (mesma pasta do .ino) e preencha.
// O secrets.h está no .gitignore e NÃO deve ser enviado ao GitHub.

#define WIFI_SSID      "NOME_DA_REDE"
#define WIFI_PASSWORD  "SENHA_DA_REDE"

// Supabase > Project Settings > Data API  (URL do projeto, sem barra no final)
#define SUPABASE_URL   "https://SEU-PROJETO.supabase.co"

// Supabase > Project Settings > API Keys > chave SECRETA (sb_secret_...)
// Fica só aqui no ESP32. Nunca coloque no site (config.js).
#define SUPABASE_SECRET_KEY "sb_secret_..."

// Tem que ser igual ao deviceId do config.js do site
#define DEVICE_ID      "estufa-1"
