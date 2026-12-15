import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import "./app/app.css";
import "./features/usage/usage.css";
import { Section } from "./app/sections";
import { useTheme } from "./app/useTheme";
import type { AccountGateway } from "./contracts/gateway";
import { AccountsProvider, accountsExtension, WithConfirmation } from "./features/accounts";
import type { AutoSwapSources } from "./features/autoswap";
import { HistoryScreen } from "./features/history";
import { createPriorityDeps, type PriorityDeps } from "./features/priority";
import { SettingsScreen } from "./features/settings";
import { AccountsView, PanelView } from "./features/status";
import { UsageScreen } from "./features/usage";
import { type Locale, resolveLocale } from "./i18n";
import { createAccountGateway } from "./platform/accounts";
import { createAutoSwapPort } from "./platform/autoswap";
import { type CcaGateway, createCcaGateway } from "./platform/cca";
import { createInsightsPort } from "./platform/history";
import { createNotificationsPort } from "./platform/notifications";
import { createPanelGateway, type PanelGateway } from "./platform/panel";
import { isNativeRuntime, type NativeInvoke, nativeInvoke } from "./platform/runtime";
import { createSettingsPort } from "./platform/settings";
import { createStartupGateway } from "./platform/startup";

/** Janela do painel compacto da bandeja (o nativo abre o mesmo endereço com este trecho). */
const PANEL_HASH = "#/panel";

/** Fora do Tauri (só no desenvolvimento) o lado nativo vem de um arquivo de exemplo. */
async function resolveInvoke(): Promise<NativeInvoke> {
  // Em desenvolvimento, `?demo=usage` troca o lado nativo por dados fictícios (src/features/usage/demo.ts).
  if (import.meta.env.DEV) {
    const demo = new URLSearchParams(window.location.search);
    if (demo.get("demo") === "usage") {
      return (await import("./features/usage/demo")).demoInvoke(demo.get("state"));
    }
    // Configurações, histórico e saúde, com as fixtures do contrato (src/features/settings/demo.ts).
    if (demo.get("demo") === "settings") {
      return (await import("./features/settings/demo")).createSettingsDemo(demo.get("state")).invoke;
    }
  }
  if (import.meta.env.DEV && !isNativeRuntime()) {
    const { createFixtureInvoke } = await import("./dev/fixtureInvoke");
    return createFixtureInvoke();
  }
  return nativeInvoke;
}

function PanelRoot({
  gateway,
  panel,
  accounts,
  locale,
  autoSwap,
  priority,
}: {
  readonly gateway: CcaGateway;
  readonly panel: PanelGateway;
  readonly accounts: AccountGateway;
  readonly locale: Locale;
  readonly autoSwap: AutoSwapSources;
  readonly priority: PriorityDeps;
}) {
  useTheme();
  return (
    // A troca de conta do painel é a da tela Contas: o mesmo quadro, a mesma confirmação, o mesmo "Desfazer".
    <AccountsProvider deps={{ accounts, cca: gateway, status: gateway, locale, priority }}>
      <PanelView
        gateway={gateway}
        panel={panel}
        locale={locale}
        autoSwap={autoSwap}
        extension={{ Frame: accountsExtension.Frame, RowAction: accountsExtension.RowAction }}
      />
    </AccountsProvider>
  );
}

async function start() {
  const container = document.getElementById("root");
  if (container === null) throw new Error("missing #root element");

  const locale = resolveLocale(navigator.languages);
  document.documentElement.lang = locale;
  const invoke = await resolveInvoke();
  const gateway = createCcaGateway(invoke);
  const insights = createInsightsPort(invoke);
  const notifications = createNotificationsPort(invoke);
  const panel = createPanelGateway(invoke);
  const startup = createStartupGateway(invoke);
  const priority = createPriorityDeps(invoke);

  const root = createRoot(container);
  // Fora do Tauri (só no desenvolvimento) o canal é um objeto simples que o lado de exemplo preenche.
  const accounts = createAccountGateway(
    invoke,
    isNativeRuntime() ? undefined : () => ({ onmessage: () => undefined }),
  );
  const settings = createSettingsPort(accounts, invoke);
  // O painel da troca automática lê o ajuste (ligada ou desligada) e o vigia pelas portas que já existem.
  const autoSwap: AutoSwapSources = {
    port: createAutoSwapPort(invoke),
    readEnabled: async () => {
      const values = await settings.readValues();
      if (!values.ok) return values;
      const entry = values.value.find((item) => item.key === "autoSwap");
      return { ok: true, value: entry?.value === true };
    },
    readGuard: async () => (await insights.readHealth()).guard,
  };
  if (window.location.hash === PANEL_HASH) {
    // A janela do painel é transparente: o fundo e o canto arredondado são do contêiner do painel.
    document.documentElement.dataset.surface = "panel";
    root.render(
      <StrictMode>
        <PanelRoot
          gateway={gateway}
          panel={panel}
          accounts={accounts}
          locale={locale}
          autoSwap={autoSwap}
          priority={priority}
        />
      </StrictMode>,
    );
    return;
  }
  const views = {
    accounts: (
      <AccountsProvider deps={{ accounts, cca: gateway, status: gateway, locale, priority }}>
        <AccountsView
          gateway={gateway}
          startup={startup}
          locale={locale}
          extension={accountsExtension}
          autoSwap={autoSwap}
        />
      </AccountsProvider>
    ),
    [Section.Usage]: <UsageScreen port={gateway} locale={locale} />,
    [Section.History]: (
      <HistoryScreen insights={insights} status={gateway} schedules={settings} locale={locale} />
    ),
    // A confirmação por botão é a janela das contas, a mesma da troca e do cadastro.
    [Section.Settings]: (
      <WithConfirmation locale={locale}>
        {(confirmation) => (
          <SettingsScreen
            settings={settings}
            insights={insights}
            notifications={notifications}
            locale={locale}
            confirmation={confirmation}
            autoSwap={autoSwap.port}
            status={gateway}
          />
        )}
      </WithConfirmation>
    ),
  };
  root.render(
    <StrictMode>
      <App locale={locale} views={views} />
    </StrictMode>,
  );
}

void start();
