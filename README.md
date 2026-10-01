# 🎛️ Sonority Web DAW

> **Digital Audio Workstation (DAW) de Alta Performance 100% Web**, desenvolvida com **React**, **TypeScript**, **Tailwind CSS**, **Web Audio API**, **Netlify Functions** e **Supabase**.

---

## 🌟 Funcionalidades Implementadas

### 1. 🚀 Landing Page Moderna
- **Hero Section**: Apresentação de impacto destacando produção no navegador sem instalação de VSTs pesados.
- **Showcase de Recursos**: Multitrack, Plugins Nativos, IA de Mixagem/Masterização e Armazenamento na Nuvem.
- **CTAs Inteligentes**: Botão de acesso instantâneo ao estúdio e fluxo de cadastro/login.

### 2. 🔐 Autenticação e Perfis (Supabase Auth)
- **Login e Registro**: Validação em tempo real, persistência de sessão e feedback visual.
- **Painel do Produtor ("Meu Perfil")**: Edição de nome/avatar e listagem de projetos salvos com opções de abrir, renomear e excluir.
- **Preferências de Áudio**: Ajuste de *Buffer Size* (128 a 2048 samples com cálculo dinâmico de latência), *Sample Rate* (44.1, 48 e 96 kHz), seleção de dispositivos de entrada (microfone/interface) e saída (monitores/fones).

### 3. 🎚️ Core da DAW (Workstation Studio)
- **Barra de Transporte Superior**: Play, Pause, Stop, Record (gravação com microfone nativo via Web Audio API), Loop, ajuste de BPM e metrônomo por síntese analógica.
- **Suporte Nativo a Teclados e Controladores MIDI (USB & Bluetooth)**:
  - Detecção automática de dispositivos via **Web MIDI API** através do hook `useMIDI`.
  - Sintetizador polifônico analógico em tempo real (Sawtooth + Sub-oscillator + Lowpass Filter com envelope ADSR rápido) acionado diretamente pelas notas `NoteOn`/`NoteOff`.
  - Monitor visual de notas musicais em tempo real e seletor `MIDIControllerSelector` no painel de configurações.
- **Timeline Multitrack**:
  - Geração de *waveforms* em tempo real com Canvas de alta resolução.
  - Importação de arquivos de áudio (.wav / .mp3) com persistência local no desktop e suporte a armazenamento em nuvem na versão web.
  - Ferramenta de corte (**Split**) e movimentação livre de blocos (arraste horizontal no tempo).
- **Console de Mixagem (Mixer)**:
  - Faders verticais de volume por canal com mostrador em dB.
  - **VU Meters em Tempo Real**: Medidores LED animados via `AnalyserNode`.
  - Controles de Pan estéreo, Mute, Solo e canal Master dedicado.

### 4. 🎛️ Plugins DSP Nativos Integrados
- **EQ Paramétrico 3-Band**:
  - Gráfico dinâmico com curva visual de resposta em frequência calculada em SVG.
  - Low Shelf, Peaking Mid (com controle de Q) e High Shelf com knobs interativos tipo hardware analógico.
- **Compressor de Dinâmica Analógico**:
  - Controles de Threshold, Ratio, Attack, Release e Knee.
  - Medidor de **Gain Reduction (GR)** em tempo real.
- **Espacializador Estéreo (Delay & Reverb)**:
  - Controle de Time, Feedback e Dry/Wet Mix com visualizador de reflexões sonoras.

### 5. 🤖 IA Integrada (Smart Mix & Master)
- **Renderizador Offline (`OfflineAudioContext`)**: Renderiza o projeto em segundo plano em alta velocidade.
- **Extração Espectral**: Calcula níveis de pico, RMS e balanço de frequências.
- **Netlify Serverless Function (`ai-mix-assistant.ts`)**:
  - Diagnóstico acústico das pistas.
  - Geração de sugestões automáticas de ganho, equalização e compressão em JSON.
  - Aplicação dos parâmetros recomendados diretamente nos plugins dos canais.

### 6. 💾 Renderização e Exportação
- Renderização offline com barra de progresso.
- Conversão direta de `AudioBuffer` para arquivo **WAV 16-bit PCM** puro ou MP3.
- Download imediato para o computador e upload automático no Supabase Storage.

---

## 📁 Estrutura do Projeto

```text
recdaw/
├── netlify/
│   └── functions/
│       └── ai-mix-assistant.ts       # Função serverless da IA de mixagem
├── supabase/
│   └── schema.sql                    # Esquema SQL com RLS, tabelas e triggers
├── src/
│   ├── types/
│   │   └── daw.ts                    # Interfaces de faixas, clips, plugins e projetos
│   ├── services/
│   │   ├── audioEngine.ts            # Web Audio API Engine central (DSP, nós, offline render)
│   │   ├── supabase.ts               # Conexão e cliente Supabase
│   │   ├── projectService.ts         # Persistência e demo synth generator
│   │   └── aiService.ts              # Integração cliente com a função de IA
│   ├── components/
│   │   ├── landing/                  # Landing page (Hero, Features, Footer)
│   │   ├── daw/                      # Toolbar, Timeline, Mixer, WaveformViewer, TrackHeader
│   │   ├── plugins/                  # ParametricEQ, CompressorPlugin, ReverbDelay, Knob
│   │   ├── ai/                       # AIMasterModal
│   │   ├── export/                   # ExportModal (Bouncing)
│   │   ├── auth/                     # AuthModal (Login/Cadastro)
│   │   ├── profile/                  # ProfileView (Gerenciamento de projetos)
│   │   └── settings/                 # AudioSettingsModal
│   ├── App.tsx                       # Componente orquestrador principal
│   ├── main.tsx                      # Ponto de entrada React
│   └── index.css                     # Estilos globais e Tailwind v4
├── netlify.toml                      # Configuração de build, SPA redirects e funções
└── vite.config.ts                    # Configuração Vite com Tailwind CSS
```

---

## 🚀 Como Executar Localmente

### 1. Pré-requisitos
- Node.js v18+ (testado no Node v22)
- npm ou yarn

### 2. Instalação e Execução
```bash
# Instalar dependências
npm install

# Iniciar servidor de desenvolvimento
npm run dev
```
Acesse a aplicação em `http://localhost:3000`.

---

## 🗄️ Configuração do Banco de Dados no Supabase

1. Crie um projeto gratuito em [supabase.com](https://supabase.com).
2. No painel do Supabase, acesse **SQL Editor** e execute o script contido em:
   - `supabase/schema.sql`
  - Para projetos existentes, execute também `supabase/migration_add_project_videos.sql`.
3. O schema cria os buckets `project-audio`, `project-videos` e `renders`. O bucket `project-videos` é público para reprodução pelo link do telão; somente usuários autenticados podem enviar arquivos, e cada usuário só grava na própria pasta.
4. Copie suas credenciais em **Project Settings > API**:
   - Copie a **URL do Projeto** e a **chave pública anon**.
5. Crie um arquivo `.env` na raiz do projeto com:
   ```env
   VITE_SUPABASE_URL=https://seu-projeto.supabase.co
   VITE_SUPABASE_ANON_KEY=sua-chave-anonima
  VITE_PUBLIC_APP_URL=https://seu-dominio-publico
   ```
  O upload de vídeos compartilháveis exige usuário autenticado. `VITE_PUBLIC_APP_URL` define a origem dos links públicos copiados para o telão.
> *Nota: Na versão web, sem `.env`, o aplicativo usa o armazenamento local do navegador. No instalador desktop, projetos e mídias ficam em `Documentos/SonorityDAW/Projects/<id-do-projeto>`; cada pasta contém o manifesto do projeto e as subpastas `Media/Audio` e `Media/Video`. A importação local não exige conexão com o Supabase. Compartilhamento de vídeo por link e uploads explícitos continuam dependendo do Supabase.*

---

## 🌐 Deploy na Netlify

1. Faça push do repositório para o GitHub/GitLab.
2. No dashboard da [Netlify](https://www.netlify.com/), selecione **Add new site > Import an existing project**.
3. O arquivo [netlify.toml](file:///c:/Users/Home/Documents/Eng%20Software/recdaw/netlify.toml) já define:
   - **Build Command**: `npm run build`
   - **Publish Directory**: `dist`
   - **Functions Directory**: `netlify/functions`
4. Em **Site Configuration > Environment Variables**, adicione `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` e `VITE_PUBLIC_APP_URL` com o domínio público do site.
5. Clique em **Deploy Site**.
