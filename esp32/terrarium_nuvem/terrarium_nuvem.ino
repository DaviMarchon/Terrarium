/*
  Terrarium — envio das leituras para a nuvem (Supabase)

  A cada INTERVALO_ENVIO_MS o ESP32 manda um POST com as leituras para a
  tabela "readings". O site (hospedado na internet) lê dessa tabela, então
  funciona de qualquer lugar. O ESP32 só faz conexão de SAÍDA: não precisa
  mexer no roteador.

  Como usar:
    1. Copie secrets.example.h para secrets.h e preencha.
    2. Troque as funções ler...() abaixo pelas leituras reais dos sensores
       (ou chame este envio dentro do código de vocês — veja enviarLeituras()).
    3. Se um sensor falhar, devolva NAN: o site mostra "Falha no sensor".
    4. Abra o Monitor Serial (115200). Sucesso = "HTTP 201".

  Bibliotecas: apenas as que já vêm com o pacote ESP32 (WiFi, WiFiClientSecure, HTTPClient).
*/

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include "secrets.h"

const unsigned long INTERVALO_ENVIO_MS = 15000;   // envio a cada 15 s
unsigned long ultimoEnvio = 0;

// ---------- SUBSTITUA pelas leituras reais dos sensores ----------
float lerTemperatura()  { return 25.0; }   // °C
float lerUmidadeAr()    { return 60.0; }   // %
float lerUmidadeSolo()  { return 45.0; }   // %
float lerLuminosidade() { return 300.0; }  // unidade do sensor
// ------------------------------------------------------------------

void conectarWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  Serial.print("Conectando ao Wi-Fi");
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  unsigned long inicio = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - inicio < 15000) {
    delay(500);
    Serial.print(".");
  }
  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("\nWi-Fi OK. IP: ");
    Serial.println(WiFi.localIP());
  } else {
    Serial.println("\nSem Wi-Fi (vai tentar de novo).");
  }
}

// NAN (sensor falhou) vira null no JSON
String numero(float valor, int casas) {
  return isnan(valor) ? "null" : String(valor, casas);
}

bool enviarLeituras() {
  if (WiFi.status() != WL_CONNECTED) return false;

  String json = "{";
  json += "\"device_id\":\"" DEVICE_ID "\",";
  json += "\"temperature\":"   + numero(lerTemperatura(), 1)  + ",";
  json += "\"air_humidity\":"  + numero(lerUmidadeAr(), 0)    + ",";
  json += "\"soil_moisture\":" + numero(lerUmidadeSolo(), 0)  + ",";
  json += "\"luminosity\":"    + numero(lerLuminosidade(), 0) + ",";
  json += "\"wifi_rssi\":"     + String(WiFi.RSSI())          + ",";
  json += "\"uptime_sec\":"    + String((unsigned long)(millis() / 1000));
  json += "}";

  // setInsecure(): conecta por HTTPS sem validar o certificado do servidor.
  // Simples para o projeto; para produção, use setCACert() com o certificado raiz.
  WiFiClientSecure client;
  client.setInsecure();

  HTTPClient http;
  http.setTimeout(8000);
  if (!http.begin(client, String(SUPABASE_URL) + "/rest/v1/readings")) return false;

  http.addHeader("Content-Type", "application/json");
  http.addHeader("apikey", SUPABASE_SECRET_KEY);
  http.addHeader("Prefer", "return=minimal");

  int codigo = http.POST(json);
  Serial.printf("POST %s -> HTTP %d\n", json.c_str(), codigo);
  if (codigo != 201) Serial.println(http.getString());   // mostra o motivo do erro
  http.end();
  return codigo == 201;
}

void setup() {
  Serial.begin(115200);
  delay(500);
  conectarWifi();
}

void loop() {
  conectarWifi();   // reconecta sozinho se o Wi-Fi cair

  if (millis() - ultimoEnvio >= INTERVALO_ENVIO_MS) {
    ultimoEnvio = millis();
    enviarLeituras();
  }

  // ... o restante do código de vocês (ventoinha, luz, leitura dos sensores) ...
}
