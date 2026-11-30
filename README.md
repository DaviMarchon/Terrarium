# Terrarium — Monitoramento digital de Estufa

Painel web da estufa controlada por um **ESP32**. O site **é uma tela de
monitoramento ambiental**: mostra temperatura, umidade do ar, umidade do solo e luminosidade, e
funciona **de qualquer lugar** (ex.: você no trabalho, a planta em casa). Ventoinha e iluminação
são tratadas no código do ESP32 e não aparecem no site.

## Como funciona

```
ESP32 (em casa) ── envia a cada 15 s ──▶ Supabase (banco na nuvem) ◀──lê── Site
```

- O ESP32 só faz conexões de **saída** pelo Wi-Fi de casa: não precisa abrir portas nem mexer no roteador.
- O site fica na internet e só **lê** os dados. Não envia comandos.
- Tudo usa planos gratuitos (Supabase e GitHub Pages).

## Arquivos

| Arquivo | Função |
|---------|--------|
| `index.html`, `style.css`, `script.js` | O site (HTML/CSS/JS puros, sem bibliotecas) |
| `config.js` | Endereço do Supabase e chave **pública** — você preenche |
| `supabase.sql` | Cria a tabela de leituras e as regras de segurança |
| `esp32/terrarium_nuvem/` | Sketch do ESP32 que envia as leituras (+ `secrets.example.h`) |
| `API.md` | Formato dos dados trocados |
