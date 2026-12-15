# Tabela de preços

`prices.json` guarda o preço de tabela da API da Anthropic, em dólar por milhão de tokens. O app usa essa tabela para mostrar o custo como "equivalente a preço de tabela da API".

- `version` e `retrievedAt`: dia em que a tabela foi lida na fonte. O app avisa quando ela tem mais de 45 dias.
- `sources`: onde cada número foi lido, com a data de acesso.
- `multipliers`: escrita de cache de 5 minutos (1,25x), de 1 hora (2x), leitura de cache (0,1x do preço de entrada, salvo `cacheReadMultiplier` do modelo) e inferência só nos EUA (1,1x, nos modelos com `usInference`).
- `models[].fast`: preço do modo rápido, quando o modelo tem. Sem ele, o modo rápido do modelo fica "sem preço".
- `unpriced`: modelos que existem mas não têm preço único ou cujo identificador não foi confirmado. Aparecem como "sem preço" na tela; nunca ganham um preço por palpite. `kind` (`prompt-size` ou `unconfirmed`) escolhe a nota que a tela mostra ao lado do modelo.

A rotina `scripts/update-pricing.mjs` atualiza o arquivo (veja o cabeçalho do script). Uma pessoa pode sobrepor o preço de qualquer modelo, ou cadastrar um modelo novo, na própria tela (preços a partir de zero); isso fica só no computador dela e não altera este arquivo.
