# Draw Your Rock — sistema oficial de pedras

## Fluxo (Regra 2)

| Passo | O que acontece | Onde |
|---|---|---|
| 1. Desenhar | O jogador desenha o contorno com mouse ou dedo. O traço é gravado em **pixels de tela** | `Tools.rockPointerDown/Move` |
| 2. Validar | O contorno precisa fechar e não pode se cruzar. Depois ele é medido contra os limites da fase | `RockShape.validateStroke` |
| 3. Gerar | Malha 3D extrudada com chanfro low-poly, mais corpo Rapier com uma peça convexa por parte do contorno. A pedra fica segura na âncora ao lado da torre | `DrawnRock` |
| 4. Mirar | Arrastar a partir de qualquer ponto da tela | `Tools.aimShot` |
| 5. Direção | Oposta ao vetor de arraste, como um estilingue | `aimShot` |
| 6. Força | Distância do arraste: zona morta de 3% e 100% em 30% da altura da tela | `aimShot` |
| 7. Pré-visualização | Pontos da trajetória estimada, seta de direção colorida pela força e barra com `% · m/s` | `Tools.drawRockUI` |
| 8. Lançar | Ao soltar, o corpo vira dinâmico e recebe `applyImpulse` real no Rapier | `DrawnRock.launch` |

**Cancelamentos:**
- Soltar dentro da zona morta, **Esc** ou **botão direito** cancela a mira, e a pedra continua pronta.
- Repetir Esc ou botão direito, tocar no botão **Descartar pedra** ou trocar de ferramenta descarta a pedra.
- A energia só é cobrada no lançamento.

**Toque:** só o primeiro dedo controla o desenho e a mira. Um toque interrompido pelo sistema cancela o gesto.

## Limite progressivo (Regra 1)

Tudo fica em `src/config/gameplay.js` (`ROCK_PHASE_LIMITS`):

| Fase | Área máx. (m²) | Volume máx. (m³) | Massa máx. (kg) | Partes convexas máx. | Estado |
|---|---|---|---|---|---|
| 1 | 1,6 | 1,7 | 5,1 | 4 | calibrada |
| 2 | 2,6 | 3,4 | 10,2 | 6 | **provisória** |
| 3 | 3,8 | 5,8 | 17,4 | 8 | **provisória** |

- **Fase 1:** calibrada pela pedra antiga (esfera de raio 0,58–0,70 m e densidade 3, ou seja, 1,06–1,54 m² e 2,4–4,3 kg).
- **Fases 2 e 3:** ainda não existem no jogo. Os números delas são só referência e precisam ser revistos quando as fases forem criadas.
- **Complexidade:** número de partes convexas que o formato exige (círculo = 1, "L" = 2, estrela = muitas). É também o número de colisores, então limita o custo da física. Há ainda um teto técnico de 40 vértices.
- **Formato:** o desenho **nunca** é alterado para caber no limite. O painel de capacidade mostra cada limite e fica vermelho no que passou. O traço recusado pisca em vermelho e a mensagem diz qual limite estourou.
- **Simplificação:** remove só o tremido do ponteiro, com tolerância de 2,5% do tamanho, antes de gerar a geometria.
- **Escala:** a pedra tem 0,4 do tamanho desenhado no plano do cenário (`drawScale`). Em tamanho real, a pedra da Fase 1 teria ~40 px na tela.

## Força e massa

- Impulso: `J = v(força) · √(m · massaRef)`, com `massaRef` = 3,3 kg (a pedra antiga média).
- Velocidade de saída: `J/m`. Uma pedra pesada sai mais lenta, mas com mais impulso, então o peso continua influindo.
- Limites: impulso entre 6 e 160 N·s e velocidade de no máximo 42 m/s.
- O Rapier recalcula a massa efetiva só dentro do passo de simulação. Por isso o impulso é aplicado no passo seguinte à liberação (1/60 s, com gravidade desligada só nesse passo).

## Dano por energia de impacto

`dano = 0,078 · ½ · m · v²_relativa` (acima de 4 m/s, teto de 400), em `Game.applyImpact`.

A pedra média antiga chegando a ~25 m/s causa ~80 de dano, como antes. As outras fontes de dano (pedregulhos, bombas, barris) continuam com o cálculo anterior.

## O que mudou no sistema antigo

- A pedra que cai do céu (`Tools.dropRock`) **não é mais usada pelo jogador**. Ela continua no código, marcada como LEGADO, porque o teste do barril a usa.
- Custo (10 de energia) e recarga (0,35 s) foram mantidos.

## Testes

- `node tests/rock-draw.mjs`: 29 verificações com mouse real e toque real via CDP, em tela de celular deitado.
- `node tests/smoke.mjs`: o teste geral agora desenha e lança uma pedra com o mouse. O bot da vitória usa só pedras desenhadas e lançadas pelo mesmo caminho do jogador.

## Pendências de balanceamento

O jogador humano precisa de tempo para desenhar cada pedra, então dispara menos que o bot. Os valores das ondas não foram alterados. Ajustar isso depende de alguém jogando de verdade.
