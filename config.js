/* ============================================================
   Configuração do site Terrarium

   Preencha as duas linhas abaixo com os dados do SEU projeto no Supabase
   (Supabase → Project Settings → API Keys / Data API):

     supabaseUrl : endereço do projeto, ex.: "https://abcdefghijk.supabase.co"
     supabaseKey : chave PÚBLICA — a "publishable key" (sb_publishable_...)
                   ou, em projetos antigos, a chave "anon".

   ⚠ NUNCA coloque aqui a chave SECRETA ("secret key" / "service_role").
     Este arquivo é público (vai para o GitHub e para o site). A chave pública
     só consegue LER a tabela de leituras; quem escreve é o ESP32, com a chave
     secreta, guardada apenas no secrets.h dele.
============================================================ */

window.TERRARIUM_CONFIG = {
    supabaseUrl: "https://ocpeomumpiqzmjjmlfqe.supabase.co",
    supabaseKey: "sb_publishable_nLd_6tjt8OQpMCIdz_8k_w_n_vXVPY6",

    // Nome da estufa. Tem que ser igual ao DEVICE_ID do secrets.h do ESP32.
    deviceId: "estufa-1",

    // Segundos sem leitura nova até o site avisar "A estufa parou de enviar dados".
    // O ESP32 envia a cada ~15 s, então 90 s tolera algumas falhas seguidas.
    staleAfterSec: 90
};
