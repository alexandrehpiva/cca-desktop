import { type ReactNode, useState } from "react";
import {
  ApprovalCard,
  Badge,
  BadgeTone,
  Banner,
  BannerTone,
  Button,
  ButtonVariant,
  Card,
  ChatMessage,
  Dialog,
  Gauge,
  IconButton,
  MessageRole,
  Meter,
  Segmented,
  SelectField,
  Skeleton,
  Spinner,
  StateKind,
  StateView,
  Switch,
  TextField,
} from "./index";

/**
 * Catálogo de componentes para olhar e testar o design system. Só existe no desenvolvimento (#/design).
 * Os números abaixo são valores de demonstração do catálogo, não contas nem consumo de ninguém.
 */
const SWATCHES = [
  ["bg", "Window"],
  ["surface", "Surface"],
  ["surface-2", "Surface 2"],
  ["surface-3", "Surface 3"],
  ["accent", "Accent"],
  ["ok", "OK"],
  ["warn", "Warning"],
  ["danger", "Danger"],
] as const;

function Block({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="gallery__block">
      <h2 className="gallery__h">{title}</h2>
      <div className="gallery__row">{children}</div>
    </section>
  );
}

function SampleAccount({
  name,
  kind,
  active,
  five,
  week,
  badge,
}: {
  readonly name: string;
  readonly kind: string;
  readonly active?: boolean;
  readonly five: number | null;
  readonly week: number | null;
  readonly badge: ReactNode;
}) {
  return (
    <Card>
      <div className="sample">
        <Gauge
          label={`${name}, 5 h`}
          percent={five}
          unmeasuredText="Not measured"
          caption="5 h"
          glow={active === true}
        />
        <div className="sample__body">
          <div className="sample__head">
            <strong>{name}</strong>
            {badge}
          </div>
          <span className="sample__kind">{kind}</span>
          <Meter label="Week" percent={week} unmeasuredText="Not measured" detail="Renews Mon" />
        </div>
      </div>
    </Card>
  );
}

export default function Gallery() {
  const [dialog, setDialog] = useState(false);
  const [on, setOn] = useState(true);
  const [seg, setSeg] = useState("a");
  const [decision, setDecision] = useState("");
  return (
    <main className="gallery">
      <header className="gallery__top">
        <h1>Design system catalog</h1>
        <a href="#/accounts">Back to the app</a>
      </header>
      <p className="gallery__note">
        Demo values only. Follow the system theme or switch the OS appearance to compare.
      </p>

      <Block title="Color">
        {SWATCHES.map(([token, name]) => (
          <div key={token} className="swatch">
            <span className="swatch__chip" style={{ background: `var(--${token})` }} />
            {name}
          </div>
        ))}
      </Block>

      <Block title="Type">
        <div className="gallery__col">
          <div style={{ fontSize: "var(--text-2xl)", fontWeight: 700 }}>Usage at a glance</div>
          <div style={{ fontSize: "var(--text-xl)", fontWeight: 650 }}>Section title</div>
          <div>Body text with a readable measure for longer explanations.</div>
          <div style={{ color: "var(--text-muted)" }}>Muted text for hints and secondary detail.</div>
          <div className="num">0123456789 tabular figures 42%</div>
        </div>
      </Block>

      <Block title="Buttons">
        <Button variant={ButtonVariant.Primary} icon="plus">
          Primary
        </Button>
        <Button>Secondary</Button>
        <Button variant={ButtonVariant.Ghost}>Ghost</Button>
        <Button variant={ButtonVariant.Danger}>Danger</Button>
        <Button variant={ButtonVariant.Primary} loading>
          Loading
        </Button>
        <Button disabled>Disabled</Button>
        <Button size="sm">Small</Button>
        <IconButton icon="refresh" label="Measure now" />
        <IconButton icon="sparkle" label="Assistant" pressed />
      </Block>

      <Block title="Badges">
        <Badge dot tone={BadgeTone.Success}>
          In use
        </Badge>
        <Badge dot tone={BadgeTone.Warning}>
          Near the limit
        </Badge>
        <Badge dot tone={BadgeTone.Danger}>
          Blocked
        </Badge>
        <Badge tone={BadgeTone.Accent}>Work</Badge>
        <Badge>Not measured</Badge>
      </Block>

      <Block title="Gauge and meter">
        <Gauge label="Low" percent={23} unmeasuredText="Not measured" caption="5 h" glow />
        <Gauge label="Mid" percent={76} unmeasuredText="Not measured" caption="5 h" />
        <Gauge label="High" percent={96} unmeasuredText="Not measured" caption="5 h" />
        <Gauge label="None" percent={null} unmeasuredText="Not measured" caption="5 h" />
        <Gauge label="Small" percent={58} unmeasuredText="Not measured" size="sm" />
        <Gauge label="Large" percent={42} unmeasuredText="Not measured" size="lg" caption="week" glow />
        <div className="gallery__col gallery__wide">
          <Meter label="Five-hour window" percent={34} unmeasuredText="Not measured" detail="Renews in 2 h" />
          <Meter label="Week" percent={78} unmeasuredText="Not measured" />
          <Meter label="Week" percent={97} unmeasuredText="Not measured" />
          <Meter label="Week" percent={null} unmeasuredText="Not measured" />
        </div>
      </Block>

      <Block title="Account cards (composition sample)">
        <div className="gallery__cards">
          <SampleAccount
            name="Sample A"
            kind="Work"
            active
            five={34}
            week={18}
            badge={
              <Badge dot tone={BadgeTone.Success}>
                In use
              </Badge>
            }
          />
          <SampleAccount
            name="Sample B"
            kind="Work"
            five={100}
            week={61}
            badge={
              <Badge dot tone={BadgeTone.Danger}>
                Blocked
              </Badge>
            }
          />
          <SampleAccount
            name="Sample C"
            kind="Personal"
            five={null}
            week={null}
            badge={<Badge>Not measured</Badge>}
          />
        </div>
      </Block>

      <Block title="Fields">
        <div className="gallery__fields">
          <TextField
            label="Account name"
            hint="Shown in the panel and in the history."
            placeholder="For example, Work"
          />
          <TextField label="Account name" error="Use a name that is not taken yet." defaultValue="Work" />
          <SelectField label="Class" defaultValue="work">
            <option value="work">Work</option>
            <option value="personal">Personal</option>
          </SelectField>
          <Switch
            label="Switch automatically"
            hint="Moves to another account before the limit is reached."
            checked={on}
            onChange={setOn}
          />
          <Segmented
            legend="Demo"
            value={seg}
            onChange={setSeg}
            options={[
              { value: "a", label: "Day" },
              { value: "b", label: "Week" },
              { value: "c", label: "Month" },
            ]}
          />
        </div>
      </Block>

      <Block title="Banners">
        <div className="gallery__col gallery__wide">
          <Banner title="Switched account">Now using Sample A. You can undo it for a few minutes.</Banner>
          <Banner tone={BannerTone.Success}>Account stored and measured.</Banner>
          <Banner tone={BannerTone.Warning} title="Measurement is old">
            The numbers are from 40 minutes ago.
          </Banner>
          <Banner tone={BannerTone.Danger} title="Could not switch">
            Another account was written to recently. Try again in a minute.
          </Banner>
        </div>
      </Block>

      <Block title="Screen states">
        <Card padded={false}>
          <StateView
            kind={StateKind.Empty}
            icon="accounts"
            title="No accounts to show"
            action={
              <Button variant={ButtonVariant.Primary} icon="plus">
                Add account
              </Button>
            }
          >
            Your accounts show up here.
          </StateView>
        </Card>
        <Card padded={false}>
          <StateView kind={StateKind.Loading} title="Loading">
            Reading the accounts.
          </StateView>
        </Card>
        <Card padded={false}>
          <StateView
            kind={StateKind.Error}
            title="Something went wrong"
            action={<Button icon="refresh">Try again</Button>}
          >
            The accounts could not be read. Check that the account tool is installed.
          </StateView>
        </Card>
        <div className="gallery__col gallery__wide">
          <Skeleton height="1.25rem" width="40%" />
          <Skeleton height="0.75rem" />
          <Skeleton height="0.75rem" width="80%" />
          <Spinner label="Loading" />
        </div>
      </Block>

      <Block title="Assistant">
        <div className="gallery__col gallery__chat">
          <ChatMessage role={MessageRole.User} roleLabel="You">
            How much is left on each account?
          </ChatMessage>
          <ChatMessage role={MessageRole.Assistant} roleLabel="Assistant">
            Sample A has room; Sample B is blocked until 15:00.
          </ChatMessage>
          <ApprovalCard
            action="Switch to Sample A"
            args={[
              ["Account", "Sample A"],
              ["From", "Sample B"],
            ]}
            labels={{ heading: "Approval needed", allow: "Allow", deny: "Deny" }}
            onDecide={(allowed) => setDecision(allowed ? "allowed" : "denied")}
          />
          {decision !== "" && <span role="status">Decision: {decision}</span>}
        </div>
      </Block>

      <Block title="Dialog">
        <Button onClick={() => setDialog(true)}>Open dialog</Button>
        <Dialog
          open={dialog}
          title="Remove this account?"
          closeLabel="Close"
          onClose={() => setDialog(false)}
          footer={
            <>
              <Button autoFocus onClick={() => setDialog(false)}>
                Cancel
              </Button>
              <Button variant={ButtonVariant.Danger} onClick={() => setDialog(false)}>
                Remove
              </Button>
            </>
          }
        >
          The stored login is deleted from this computer. You can add the account again later.
        </Dialog>
      </Block>
    </main>
  );
}
