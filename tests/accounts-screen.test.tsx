// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFixtureInvoke } from "../src/dev/fixtureInvoke";
import { AccountsProvider, accountsExtension } from "../src/features/accounts";
import { ConfirmDialog } from "../src/features/accounts/ConfirmDialog";
import { accountsEn } from "../src/features/accounts/i18n.en";
import { accountsPtBR } from "../src/features/accounts/i18n.pt-BR";
import { refusalText } from "../src/features/accounts/messages";
import { AccountsView } from "../src/features/status";
import { Locale } from "../src/i18n";
import { createAccountGateway } from "../src/platform/accounts";
import { createCcaGateway } from "../src/platform/cca";
import { createStartupGateway } from "../src/platform/startup";

type Call = { command: string; args: Record<string, unknown> | undefined };

beforeEach(() => {
  // O jsdom não implementa a janela modal nativa: abre e fecha como o navegador faria.
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
  };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

interface Options {
  readonly scenario?: string;
  readonly fixture?: string;
  readonly locale?: Locale;
  /** Troca o que o nativo responde a um comando. */
  readonly override?: (command: string, args: Record<string, unknown> | undefined) => unknown;
  readonly step?: number;
}

function open(options: Options = {}) {
  const search = `?scenario=${options.scenario ?? "ok"}&fixture=${options.fixture ?? "states"}&step=${options.step ?? 0}&delay=0`;
  const native = createFixtureInvoke(search);
  const calls: Call[] = [];
  const invoke = async (command: string, args?: Record<string, unknown>) => {
    calls.push({ command, args });
    const overridden = options.override?.(command, args);
    if (overridden !== undefined) {
      if (overridden instanceof Error) throw overridden;
      return overridden;
    }
    return native(command, args);
  };
  const locale = options.locale ?? Locale.PtBr;
  const gateway = createCcaGateway(invoke);
  const accounts = createAccountGateway(invoke, () => ({ onmessage: () => {} }));
  render(
    <AccountsProvider deps={{ accounts, cca: gateway, status: gateway, locale }}>
      <AccountsView
        gateway={gateway}
        startup={createStartupGateway(invoke)}
        locale={locale}
        timeZone="UTC"
        extension={accountsExtension}
      />
    </AccountsProvider>,
  );
  return { calls };
}

const card = (name: RegExp) => screen.findByRole("article", { name });
// A generous wait: the check also compiles Rust at the same time, and a slow machine took longer than the default second.
const dialog = (name: RegExp | string) => screen.findByRole("dialog", { name }, { timeout: 5000 });
const decisions = (calls: readonly Call[]) =>
  calls.filter((call) => call.command === "account_session_decide");

async function useAccountC() {
  const cardC = await card(/Conta C/);
  const use = within(cardC).getByRole("button", { name: /Usar esta conta/ });
  await waitFor(() => expect((use as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(use);
  return dialog("Trocar de conta?");
}

describe("switching accounts (AC-12)", () => {
  it("given an account with room, when 'use this account' is chosen, then a dialog shows what cca described and the deadline, and nothing is answered yet", async () => {
    const { calls } = open();

    const asking = await useAccountC();

    expect(within(asking).getByText("Switch to the account Conta C")).toBeTruthy();
    expect(within(asking).getByText(/Expira em [12]:\d\d/)).toBeTruthy();
    expect(within(asking).getByRole("button", { name: "Confirmar" })).toBeTruthy();
    expect(decisions(calls)).toHaveLength(0);
  });

  it("given the confirmation dialog, when it opens, then the focus is on the button that refuses", async () => {
    open();
    const asking = await useAccountC();

    await waitFor(() =>
      expect(document.activeElement).toBe(within(asking).getByRole("button", { name: "Cancelar" })),
    );
  });

  it("given the dialog, when the person confirms, then the answer carries the number of that request and the method cca announced", async () => {
    const { calls } = open();
    const asking = await useAccountC();

    fireEvent.click(within(asking).getByRole("button", { name: "Confirmar" }));

    await screen.findByText("Agora você está usando Conta C.");
    expect(decisions(calls)).toHaveLength(1);
    expect(decisions(calls)[0]?.args).toEqual({ requestId: 1, approve: true, method: "button" });
    expect(JSON.stringify(calls)).not.toMatch(/nonce/i);
  });

  it("given a confirmed switch, when the panel refreshes, then the new account is in use and Undo is offered", async () => {
    open();
    fireEvent.click(within(await useAccountC()).getByRole("button", { name: "Confirmar" }));

    await screen.findByText("Agora você está usando Conta C.");

    const newActive = await card(/Conta C/);
    await waitFor(() => expect(within(newActive).getByText("Em uso")).toBeTruthy());
    expect(within(await card(/Conta A/)).queryByText("Em uso")).toBeNull();
    expect(screen.getByRole("button", { name: "Desfazer" })).toBeTruthy();
  });

  it("given a switch that was undone, when Undo is confirmed in the same way, then the previous account is back", async () => {
    const { calls } = open();
    fireEvent.click(within(await useAccountC()).getByRole("button", { name: "Confirmar" }));
    await screen.findByText("Agora você está usando Conta C.");

    fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    const asking = await dialog("Desfazer a última troca?");
    fireEvent.click(within(asking).getByRole("button", { name: "Confirmar" }));

    await screen.findByText("Troca desfeita. De volta para Conta A.");
    expect(decisions(calls)).toHaveLength(2);
    await waitFor(() =>
      expect(within(screen.getByRole("article", { name: /Conta A/ })).getByText("Em uso")).toBeTruthy(),
    );
    expect(screen.queryByRole("button", { name: "Desfazer" })).toBeNull();
  });

  it("given the dialog, when the person cancels, then a refusal is sent, nothing changes and the active account stays", async () => {
    const { calls } = open();
    const asking = await useAccountC();

    fireEvent.click(within(asking).getByRole("button", { name: "Cancelar" }));

    await screen.findByText("Nada mudou.");
    expect(decisions(calls)[0]?.args?.approve).toBe(false);
    expect(within(await card(/Conta A/)).getByText("Em uso")).toBeTruthy();
  });

  it("given the dialog, when the window is closed with Escape, then it counts as a refusal", async () => {
    const { calls } = open();
    const asking = await useAccountC();

    fireEvent(asking, new Event("cancel", { cancelable: true }));

    await waitFor(() => expect(decisions(calls)[0]?.args?.approve).toBe(false));
  });

  it("given the deadline runs out while the dialog is open, when it passes, then it says so and Confirm is no longer possible", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    open();
    const asking = await useAccountC();

    await act(async () => {
      vi.advanceTimersByTime(121_000);
    });

    expect(within(asking).getByText(/O prazo acabou/)).toBeTruthy();
    expect((within(asking).getByRole("button", { name: "Confirmar" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("given an account without room or without login, when the cards show, then only the ones with room offer to switch", async () => {
    open();
    await card(/Conta A/);

    expect(within(await card(/Conta C/)).getByRole("button", { name: /Usar esta conta/ })).toBeTruthy();
    for (const name of [/Conta A/, /Conta B/, /Conta D/, /Conta E/]) {
      expect(within(await card(name)).queryByRole("button", { name: /Usar esta conta/ })).toBeNull();
    }
  });
});

describe("a refusal of cca (AC-13)", () => {
  it("given a recent write on the login, when the switch is refused, then the reason is plain, nothing changed and there is a retry", async () => {
    open({ scenario: "recent-write" });
    fireEvent.click(within(await useAccountC()).getByRole("button", { name: "Confirmar" }));

    const text = await screen.findByText(/O Claude Code estava usando o login atual há poucos segundos/);

    expect(text.textContent).not.toMatch(/slot|journal|nonce|vault|keychain|recent-write/i);
    expect(within(await card(/Conta A/)).getByText("Em uso")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeTruthy();
  });

  it("given a refusal, when the person tries again, then a new confirmation is asked, with a new request number", async () => {
    const { calls } = open({ scenario: "recent-write" });
    fireEvent.click(within(await useAccountC()).getByRole("button", { name: "Confirmar" }));
    await screen.findByText(/O Claude Code estava usando o login atual/);

    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    const again = await dialog("Trocar de conta?");
    fireEvent.click(within(again).getByRole("button", { name: "Confirmar" }));

    await waitFor(() => expect(decisions(calls)).toHaveLength(2));
    expect(decisions(calls).map((call) => call.args?.requestId)).toEqual([1, 2]);
  });

  it("given a swap refused for lack of room, when shown, then only the plain product sentence appears, not the English words of cca", async () => {
    open({ scenario: "no-room" });
    fireEvent.click(within(await useAccountC()).getByRole("button", { name: "Confirmar" }));

    await screen.findByText(/O cca não trocou agora/);

    expect(screen.queryByText("The account has no room left in its window.")).toBeNull();
    expect(screen.queryByText("Mais detalhes")).toBeNull();
  });

  it("given a cca older than the app needs, when the accounts show, then it says to update, offers the command and keeps the actions off", async () => {
    open({ scenario: "old-cca" });

    expect(await screen.findByText("Atualize o cca para usar isto aqui")).toBeTruthy();
    expect(screen.getByText("cca update apply")).toBeTruthy();
    await waitFor(() =>
      expect(
        (screen.getByRole("button", { name: /Usar esta conta: Conta C/ }) as HTMLButtonElement).disabled,
      ).toBe(true),
    );
    expect((screen.getByRole("button", { name: "Adicionar conta" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(screen.getAllByRole("article")).toHaveLength(5);
  });
});

async function openAddForm() {
  const add = await screen.findByRole("button", { name: "Adicionar conta" });
  await waitFor(() => expect((add as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(add);
}

async function fillAndSubmitForm(name: string, personal = false) {
  await openAddForm();
  const form = await dialog("Adicionar uma conta");
  fireEvent.change(within(form).getByLabelText("Nome"), { target: { value: name } });
  if (personal) fireEvent.click(within(form).getByRole("radio", { name: "Pessoal" }));
  fireEvent.click(within(form).getByRole("button", { name: "Continuar" }));
}

describe("adding an account (AC-08, AC-09, AC-10)", () => {
  it("given the form, when it is sent empty, then it points at the name and nothing starts", async () => {
    const { calls } = open();
    await openAddForm();
    const form = await dialog("Adicionar uma conta");

    fireEvent.click(within(form).getByRole("button", { name: "Continuar" }));

    expect(await within(form).findByText("Digite um nome.")).toBeTruthy();
    expect(calls.some((call) => call.command === "account_session_start")).toBe(false);
  });

  it("given the form, when it asks for data, then it never asks for a password or a token", async () => {
    open();
    await openAddForm();
    const form = await dialog("Adicionar uma conta");

    expect(within(form).queryByLabelText(/senha|password|token/i)).toBeNull();
    expect(form.querySelector('input[type="password"]')).toBeNull();
    expect(within(form).getByText(/O app nunca pede senha nem token/)).toBeTruthy();
  });

  it("given a name and a class, when confirmed, then every step is listed, the browser is announced and the account shows up measured later", async () => {
    const { calls } = open({ scenario: "add-code" });

    await fillAndSubmitForm("Conta F", true);
    const asking = await dialog("Adicionar esta conta?");
    fireEvent.click(within(asking).getByRole("button", { name: "Confirmar" }));

    const progress = await dialog("Adicionando Conta F");
    expect(await within(progress).findByText(/Abrimos o navegador em login\.example\.com/)).toBeTruthy();
    for (const step of [
      "Sua confirmação",
      "Entrar para guardar a conta",
      "Entrar de novo para medir o uso",
      "Conta guardada",
    ]) {
      expect(within(progress).getByText(step)).toBeTruthy();
    }
    const started = calls.find((call) => call.command === "account_session_start");
    expect(started?.args?.operation).toEqual({
      kind: "add",
      id: "conta-f",
      label: "Conta F",
      class: "personal",
      replace: false,
    });
  });

  it("given the sign-in page shows a code, when it is typed, then it goes to cca once, from a masked field, and is not kept anywhere", async () => {
    const { calls } = open({ scenario: "add-code" });
    await fillAndSubmitForm("Conta F");
    fireEvent.click(within(await dialog("Adicionar esta conta?")).getByRole("button", { name: "Confirmar" }));
    const progress = await dialog("Adicionando Conta F");
    const field = (await within(progress).findByLabelText("Código de confirmação")) as HTMLInputElement;

    expect(field.type).toBe("password");
    fireEvent.change(field, { target: { value: "654321" } });
    fireEvent.click(within(progress).getByRole("button", { name: "Enviar código" }));

    await within(progress).findByText("Código recebido.");
    const sent = calls.filter((call) => call.command === "account_session_code");
    expect(sent).toHaveLength(1);
    expect(sent[0]?.args).toEqual({ code: "654321" });
    expect(document.body.textContent).not.toContain("654321");
    expect(JSON.stringify({ ...window.localStorage })).not.toContain("654321");
    expect(
      calls
        .filter((call) => call.command !== "account_session_code")
        .some((c) => JSON.stringify(c).includes("654321")),
    ).toBe(false);
  });

  it("given the sign-in finishes, when the account is stored, then it says so and the account is in the list", async () => {
    open();
    await fillAndSubmitForm("Conta F");
    fireEvent.click(within(await dialog("Adicionar esta conta?")).getByRole("button", { name: "Confirmar" }));

    await screen.findByText("Conta F foi adicionada. Medindo o uso dela agora.");

    fireEvent.click(screen.getByRole("button", { name: "Concluir" }));
    expect(await card(/Conta F/)).toBeTruthy();
    expect(screen.getAllByRole("article")).toHaveLength(6);
  });

  it("given the browser page was closed by mistake, when 'open the page again' is chosen, then only the safe address is opened", async () => {
    const { calls } = open({ scenario: "add-code" });
    await fillAndSubmitForm("Conta F");
    fireEvent.click(within(await dialog("Adicionar esta conta?")).getByRole("button", { name: "Confirmar" }));
    const progress = await dialog("Adicionando Conta F");

    fireEvent.click(await within(progress).findByRole("button", { name: "Abrir a página de novo" }));

    const opened = calls.filter((call) => call.command === "account_open_browser");
    expect(opened).toHaveLength(1);
    expect(String(opened[0]?.args?.url)).toMatch(/^https:\/\//);
  });

  it("given a sign-in in progress, when the person cancels, then cca is told to stop and the screen says nothing was saved", async () => {
    const { calls } = open({ scenario: "add-code" });
    await fillAndSubmitForm("Conta F");
    fireEvent.click(within(await dialog("Adicionar esta conta?")).getByRole("button", { name: "Confirmar" }));
    const progress = await dialog("Adicionando Conta F");
    await within(progress).findByLabelText("Código de confirmação");

    fireEvent.click(within(progress).getByRole("button", { name: "Cancelar" }));

    await within(progress).findByText("Cancelado. Nada foi guardado.");
    expect(calls.some((call) => call.command === "account_session_cancel")).toBe(true);
    expect(screen.getAllByRole("article")).toHaveLength(5);
  });

  it("given the confirmation is refused, when the person says no, then nothing starts and nothing is stored", async () => {
    open();
    await fillAndSubmitForm("Conta F");

    fireEvent.click(within(await dialog("Adicionar esta conta?")).getByRole("button", { name: "Cancelar" }));

    await screen.findByText("Cancelado. Nada foi guardado.");
    expect(screen.getAllByRole("article")).toHaveLength(5);
  });

  it("given a login that fell on an account already registered, when it ends, then it says it is the same real account and creates no duplicate", async () => {
    open({ scenario: "same-account" });
    await fillAndSubmitForm("Conta F");
    fireEvent.click(within(await dialog("Adicionar esta conta?")).getByRole("button", { name: "Confirmar" }));

    const progress = await dialog("Adicionando Conta F");
    expect(await within(progress).findByText(/mesma conta real de uma que você já tem/)).toBeTruthy();
    expect(within(progress).getByText("Não terminou")).toBeTruthy();
    expect(screen.getAllByRole("article")).toHaveLength(5);
  });

  it("given a sign-in that failed, when it ends, then it says nothing was saved and offers to try again", async () => {
    open({ scenario: "login-failed" });
    await fillAndSubmitForm("Conta F");
    fireEvent.click(within(await dialog("Adicionar esta conta?")).getByRole("button", { name: "Confirmar" }));

    const progress = await dialog("Adicionando Conta F");

    expect(await within(progress).findByText(/O login não terminou\. Nada foi guardado/)).toBeTruthy();
    expect(within(progress).getByRole("button", { name: "Tentar de novo" })).toBeTruthy();
  });

  it("given a name that matches an existing account, when added, then the id is different and the existing one is untouched", async () => {
    const { calls } = open();

    await fillAndSubmitForm("Conta A");

    await waitFor(() => expect(calls.some((call) => call.command === "account_session_start")).toBe(true));
    const operation = calls.find((call) => call.command === "account_session_start")?.args?.operation as {
      id: string;
    };
    expect(operation.id).toBe("conta-a-2");
  });
});

describe("managing an account (AC-11)", () => {
  async function manage(name: RegExp) {
    fireEvent.click(within(await card(name)).getByRole("button", { name: /Gerenciar/ }));
    return dialog(/Conta/);
  }

  it("given an account, when it is renamed, then the panel shows the new name without asking cca to confirm", async () => {
    const { calls } = open();
    const managing = await manage(/Conta C/);

    fireEvent.change(within(managing).getByLabelText("Novo nome"), { target: { value: "Conta Nova" } });
    fireEvent.click(within(managing).getByRole("button", { name: "Renomear" }));

    await screen.findByText("Renomeada para Conta Nova.");
    expect(await card(/Conta Nova/)).toBeTruthy();
    expect(decisions(calls)).toHaveLength(0);
  });

  it("given an account, when its class changes, then the panel shows the new class", async () => {
    open();
    const managing = await manage(/Conta C/);

    fireEvent.click(within(managing).getByRole("radio", { name: "Trabalho" }));
    fireEvent.click(within(managing).getByRole("button", { name: "Salvar" }));

    await screen.findByText("Conta C agora é Trabalho.");
    await waitFor(async () => expect(within(await card(/Conta C/)).getByText("Trabalho")).toBeTruthy());
  });

  it("given the active account, when managed, then removing is off and the screen says why", async () => {
    open();
    const managing = await manage(/Conta A/);

    expect(within(managing).getByText(/Esta conta está em uso agora/)).toBeTruthy();
    expect(
      (within(managing).getByRole("button", { name: "Remover conta" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("given another account, when removed, then it takes two confirmations, the app's and cca's, and the panel drops it", async () => {
    const { calls } = open();
    const managing = await manage(/Conta C/);

    fireEvent.click(within(managing).getByRole("button", { name: "Remover conta" }));
    const sure = await dialog("Remover Conta C?");
    expect(decisions(calls)).toHaveLength(0);
    fireEvent.click(within(sure).getByRole("button", { name: "Sim, remover" }));
    const asking = await dialog("Remover esta conta?");
    fireEvent.click(within(asking).getByRole("button", { name: "Confirmar" }));

    await screen.findByText("Conta C foi removida.");
    await waitFor(() => expect(screen.queryByRole("article", { name: /Conta C/ })).toBeNull());
    expect(decisions(calls)).toHaveLength(1);
  });

  it("given the first removal question, when the person backs out, then cca is never asked", async () => {
    const { calls } = open();
    const managing = await manage(/Conta C/);
    fireEvent.click(within(managing).getByRole("button", { name: "Remover conta" }));

    fireEvent.click(within(await dialog("Remover Conta C?")).getByRole("button", { name: "Cancelar" }));

    expect(calls.some((call) => call.command === "account_session_start")).toBe(false);
    expect(await card(/Conta C/)).toBeTruthy();
  });

  it("given an account without login, when its card shows, then 'sign in again' leads to the same confirmation and ends with the account measured later", async () => {
    const { calls } = open();

    const signIn = within(await card(/Conta D/)).getByRole("button", { name: /Entrar de novo/ });
    await waitFor(() => expect((signIn as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(signIn);
    const asking = await dialog("Entrar de novo nesta conta?");
    fireEvent.click(within(asking).getByRole("button", { name: "Confirmar" }));

    await screen.findByText("Você entrou de novo em Conta D.");
    const started = calls.find((call) => call.command === "account_session_start");
    expect(started?.args?.operation).toEqual({
      kind: "add",
      id: "conta-d",
      label: null,
      class: null,
      replace: true,
    });
  }, 20_000);
});

describe("first use (AC-07)", () => {
  it("given a computer without accounts, when the app opens, then it checks cca and Claude Code and offers the first account", async () => {
    open({ fixture: "empty" });

    expect(await screen.findByText("Vamos configurar suas contas")).toBeTruthy();
    expect(await screen.findByText("O cca 0.6.0 está instalado.")).toBeTruthy();
    expect(await screen.findByText("O Claude Code 2.1.5 está instalado.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Adicionar minha primeira conta" }));
    expect(await dialog("Adicionar uma conta")).toBeTruthy();
  });

  it("given Claude Code is not installed, when checked, then it explains what to do and does not offer to add yet", async () => {
    open({
      fixture: "empty",
      override: (command) => (command === "claude_probe" ? { installed: false, version: null } : undefined),
    });

    expect(await screen.findByText("O Claude Code não foi encontrado.")).toBeTruthy();
    expect(screen.getByText(/Instale o Claude Code e entre nele uma vez/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Adicionar minha primeira conta" })).toBeNull();
  });

  it("given cca is not installed, when the app opens, then the setup explains it in product words", async () => {
    open({
      override: (command) =>
        command === "cca_status" || command === "cca_probe" ? Object.assign(new Error("x"), {}) : undefined,
    });
    cleanup();
    const failing = () => {
      throw { code: "cca-not-installed", detail: null, ccaCode: null };
    };
    open({
      override: (command) => (command === "cca_status" || command === "cca_probe" ? failing() : undefined),
    });

    expect(await screen.findByText("O cca não foi encontrado neste computador.")).toBeTruthy();
    expect(screen.getByText(/Instale o cca/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Adicionar minha primeira conta" })).toBeNull();
    expect(screen.getByRole("button", { name: "Verificar de novo" })).toBeTruthy();
  });

  it("given a cca that is too old, when the app opens without accounts, then it tells which update is missing", async () => {
    open({ fixture: "empty", scenario: "old-cca" });

    expect(await screen.findByText("O cca instalado é mais antigo do que este app precisa.")).toBeTruthy();
    expect(screen.getAllByText("cca update apply").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Adicionar minha primeira conta" })).toBeNull();
  });
});

describe("the method of confirmation", () => {
  const request = {
    kind: "confirm-required" as const,
    requestId: 4,
    method: "touch-id",
    action: "swap",
    summary: "Switch to the account Conta C",
    timeoutSeconds: 120,
  };

  it("given a method this version of the app cannot obtain, when asked, then it says so and the only way out is to cancel", async () => {
    const decided: boolean[] = [];
    render(
      <ConfirmDialog
        request={request}
        messages={accountsPtBR}
        onDecide={(approve) => decided.push(approve)}
      />,
    );

    expect(
      await screen.findByText(/Esta versão do app não sabe confirmar do jeito que o cca pediu/),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Confirmar" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(decided).toEqual([false]);
  });

  it("given the button method, when asked in English, then the dialog is in English", async () => {
    render(
      <ConfirmDialog
        request={{ ...request, method: "button" }}
        messages={accountsEn}
        onDecide={() => undefined}
      />,
    );

    expect(await screen.findByRole("dialog", { name: "Switch account?" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Confirm" })).toBeTruthy();
  });
});

describe("texts", () => {
  const flatten = (node: object, prefix = ""): [string, string][] =>
    Object.entries(node).flatMap(([key, value]) =>
      typeof value === "string" ? [[`${prefix}${key}`, value]] : flatten(value, `${prefix}${key}.`),
    );

  it("given both catalogs, when compared, then they have the same keys and no empty text", () => {
    const english = flatten(accountsEn);
    const portuguese = flatten(accountsPtBR);

    expect(portuguese.map(([key]) => key)).toEqual(english.map(([key]) => key));
    expect([...english, ...portuguese].every(([, text]) => text.trim() !== "")).toBe(true);
  });

  it("given every refusal code of the protocol, when the catalog is read, then each has a plain sentence", () => {
    const codes = [
      "recent-write",
      "locked",
      "incoherent-slot",
      "not-confirmed",
      "unknown-account",
      "account-exists",
      "same-real-account",
      "no-login",
      "active-account",
      "identity-mismatch",
      "state-changed",
      "invalid-input",
      "invalid-value",
      "already-exists",
      "config-invalid",
      "unsupported",
      "login-failed",
      "login-cancelled",
      "login-timeout",
      "swap-refused",
      "swap-failed",
      "failed",
      "internal",
    ];

    for (const code of codes) {
      expect(Object.keys(accountsPtBR.refusal)).toContain(code);
    }
  });

  it("given the product texts, when scanned, then none carries internal words", () => {
    const text = [...flatten(accountsEn), ...flatten(accountsPtBR)].map(([, value]) => value).join(" ");

    expect(text).not.toMatch(/\b(nonce|keychain|vault|journal|slot|stdin|jsonl)\b|~\/\.claude/i);
  });
});

describe("a refusal cca gives that the app has no sentence for", () => {
  it("given a code the app does not know, when the text is chosen, then the general product sentence is used", () => {
    expect(refusalText(accountsPtBR, "a-code-from-the-future")).toBe(accountsPtBR.refusal.fallback);
    expect(refusalText(accountsEn, null)).toBe(accountsEn.refusal.fallback);
  });
});
