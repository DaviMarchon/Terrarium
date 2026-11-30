# Terrarium — Estufa Inteligente Automatizada

Painel web da estufa inteligente controlada por um **ESP32**. O site é **somente uma tela de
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

## Passo a passo

### 1. Criar o banco (Supabase)
1. Crie uma conta e um projeto em <https://supabase.com>.
2. Abra **SQL Editor → New query**, cole o conteúdo de `supabase.sql` e clique em **Run**.
3. Em **Project Settings → API Keys** copie:
   - a **Project URL** (`https://xxxx.supabase.co`) — em *Data API*;
   - a chave **publishable** (`sb_publishable_...`) — vai no site;
   - a chave **secret** (`sb_secret_...`) — vai **só** no ESP32.

### 2. Configurar o site
Edite `config.js` e preencha `supabaseUrl` e `supabaseKey` (chave **publishable**).
Ela é pública por natureza: o banco só permite *ler* com ela.
**Nunca** coloque a chave secret no site.

### 3. Configurar o ESP32
1. Na pasta do sketch, copie `secrets.example.h` para `secrets.h` e preencha Wi-Fi, URL, chave **secret** e `DEVICE_ID`.
2. No `terrarium_nuvem.ino`, troque as funções `ler...()` pelas leituras reais dos sensores
   (ou copie `enviarLeituras()` e `conectarWifi()` para o código de vocês).
3. Envie para o ESP32 e abra o Monitor Serial (115200). Deve aparecer `HTTP 201` a cada 15 s.
   Se aparecer outro número, veja a tabela de erros no `API.md`.

### 4. Publicar o site (GitHub Pages)
No GitHub: **Settings → Pages → Deploy from a branch → `main` / `(root)`**.
O site fica em `https://SEU-USUARIO.github.io/Terrarium/`. Abra no celular em qualquer rede.

## Testando

- Abra o site: o selo no topo deve ficar **Ao vivo** e os 4 cartões mostrar valores.
- Desligue o ESP32: depois de ~90 s o site avisa **"A estufa parou de enviar dados"**.
- Se mostrar "Não configurado", falta preencher o `config.js`.

## Avisos honestos

- **A chave secret fica dentro do ESP32.** É aceitável para um projeto próprio, mas quem tiver o
  aparelho fisicamente poderia extraí-la. Por isso `secrets.h` fica fora do GitHub. Se a chave
  vazar, gere outra no painel do Supabase.
- O sketch usa HTTPS sem validar o certificado (`setInsecure()`), para simplificar.
- 1 leitura a cada 15 s ≈ 5.760 linhas por dia. Para não encher o plano gratuito, rode de vez em
  quando o `delete` comentado no fim do `supabase.sql` (ou agende com pg_cron). Projetos gratuitos
  do Supabase também pausam após ~1 semana sem uso.
- Este código foi testado no navegador com respostas simuladas, **não** com um Supabase real nem
  com o ESP32 de verdade — o primeiro teste real é o da quarta-feira.
