import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { Award, Ban, Check, Lock } from "lucide-react";
import type { LockerSnapshot } from "@ludo/shared";
import Avatar from "./Avatar";
import Button from "./Button";
import Coin from "./Coin";
import { closeOnScrimTap } from "./dialog";
import { nameOf, ownedIn, toGetIn, wornIn, type ItemToGet, type LockerPart, type OwnedItem } from "./locker";
import { lockerMessages } from "./messages";
import ProfileFrame, { framedAvatarLook } from "./ProfileFrame";
import { seatView } from "./seatView";

interface Props {
  /** For the row that opens it to call showModal() on. */
  ref: RefObject<HTMLDialogElement | null>;
  /** The part of the Player's look it changes. */
  part: LockerPart;
  playerName: string;
  locker: LockerSnapshot;
  /** Has the Player wear this, by its id, or null for the default: resolves to whether the server kept it. */
  onWear: (id: string | null) => Promise<boolean>;
}

/** The edge of a tile, selected or not, and the padding that keeps every tile the same size whatever its edge. */
const selectedEdge = "border-2 border-ludo-ink p-2";
const ownedEdge = "border border-ludo-board-line p-[9px]";
const lockedEdge = "border border-dashed border-ludo-line p-[9px]";

/** The page's colour, lightened, behind what the Player doesn't have yet. */
const toGetPreviewLook = "bg-[color-mix(in_srgb,var(--color-ludo-page)_90%,white)]";

/** Whether it can scroll further down: a pixel short of its bottom counts as there, for rounding. */
const hasContentBelow = (scroller: HTMLElement) => {
  return scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 1;
};

// A sheet of the Locker (#86), opened from a row of the Profile's "Customise your look": on phones, a sheet that slides
// up from the bottom of the screen over a scrim, and on desktop, a card in the middle of the window, over the Profile's
// dialog. It lists what the Player has for the part, from the default, with where each came from, and the first few of
// what they don't have yet, with what gets each.
// It opens with what they wear selected. Tapping a tile selects it, and the call to action below says what can be done
// with it: wear something they have, which closes the sheet, or, disabled, that buying something for sale is coming
// soon (#87), or what unlocks the rest. Closing the sheet any other way, by a tap on the scrim or Escape, drops the
// selection.
export default function LockerSheet({ ref, part, playerName, locker, onWear }: Props) {
  const titleId = useId();
  const contentRef = useRef<HTMLDivElement>(null);
  // Whether some of the sheet is scrolled out of view below its call to action, which then casts a shadow up over it.
  const [contentBelow, setContentBelow] = useState(false);

  // Checked again as the sheet opens, as what's in it changes, and as the window does.
  useEffect(() => {
    const dialog = ref.current;
    const content = contentRef.current;
    if (!dialog || !content) return;
    const observer = new ResizeObserver(() => setContentBelow(hasContentBelow(dialog)));
    observer.observe(dialog);
    observer.observe(content);
    return () => observer.disconnect();
  }, [ref]);
  // The tile the Player selected, by its id, null being the default; undefined until they do, which selects what they
  // wear. And whether the last change failed.
  const [picked, setPicked] = useState<{ id: string | null }>();
  const [failed, setFailed] = useState(false);
  const [wearingNow, setWearingNow] = useState(false);
  const worn = wornIn(part, locker);
  const selected = picked ? picked.id : worn;
  const avatar = locker.equipped.avatar ?? null;
  const toGet = toGetIn(part, locker);
  const selectedToGet = toGet.find(({ id }) => id === selected);

  const select = (id: string | null) => {
    setPicked({ id });
    setFailed(false);
  };

  const wear = async (id: string | null) => {
    setWearingNow(true);
    const kept = await onWear(id);
    setWearingNow(false);
    if (kept) ref.current?.close();
    else setFailed(true);
  };

  // What it looks like, on the page's colour: an avatar, in the viewer's own colour, or one in its frame. A Title's
  // name is already under it, so it shows an award. No Title and no frame show a ban.
  const preview = (id: string | null) => {
    const none = <Ban size={24} className="text-ludo-on-page-muted" aria-hidden />;
    switch (part) {
      case "title":
        return id === null ? none : <Award size={24} className="text-ludo-accent-light" aria-hidden />;
      case "avatar":
        return <Avatar playerName={playerName} art={id} colours={seatView(0)} className="size-10 text-base" />;
      case "profileFrame":
        if (id === null) return none;
        return (
          <span className="relative flex size-13 items-center justify-center">
            <Avatar
              playerName={playerName}
              art={avatar}
              colours={seatView(0)}
              className={`size-10 text-base ${framedAvatarLook(id)}`}
            />
            <ProfileFrame cosmeticId={id} />
          </span>
        );
    }
  };

  const name = (id: string | null) => (id === null ? lockerMessages.defaults[part] : nameOf(part, id) ?? "");

  /** A tile to select, with its preview, its name, and what's said under it. */
  const tile = (id: string | null, under: ReactNode, edge: string, previewLook: string) => {
    const isSelected = id === selected;
    return (
      <button
        key={id ?? "default"}
        type="button"
        aria-pressed={isSelected}
        disabled={wearingNow}
        className={`flex min-w-0 cursor-pointer flex-col gap-2 rounded-[14px] bg-ludo-card-raised text-left ${
          isSelected ? selectedEdge : edge
        }`}
        onClick={() => select(id)}
      >
        <span className={`flex h-15 items-center justify-center rounded-[10px] ${previewLook}`}>{preview(id)}</span>
        {/* The name and what's under it, close together, as one label, further from the preview. */}
        <span className="flex flex-col gap-1">
          <span className="text-[13px] leading-tight font-semibold wrap-anywhere">{name(id)}</span>
          <span className="flex items-center">{under}</span>
        </span>
      </button>
    );
  };

  const ownedTile = ({ id, origin }: OwnedItem) => {
    const under = () => {
      if (id === worn) {
        return (
          <span
            className="inline-flex h-[22px] items-center gap-1 rounded-full bg-ludo-accent px-[9px] text-[11px] font-bold
              text-ludo-ink"
          >
            <Check size={11} strokeWidth={3} aria-hidden />
            {lockerMessages.equipped}
          </span>
        );
      }
      switch (origin.type) {
        case "default":
          return lockerMessages.origins.default;
        case "level":
          return lockerMessages.origins.level(origin.level);
        case "achievement":
          return lockerMessages.origins.achievement;
        case "given":
          return lockerMessages.origins.given;
        case "bought":
          return null;
      }
    };
    return tile(
      id,
      <span className="text-[11px] leading-none text-ludo-ink-muted">{under()}</span>,
      ownedEdge,
      "bg-ludo-page",
    );
  };

  const toGetTile = ({ id, unlock }: ItemToGet) => {
    switch (unlock.type) {
      case "price":
        return tile(
          id,
          <span className="inline-flex items-center gap-1 text-xs leading-none font-bold">
            {lockerMessages.price(unlock.price)}
            <Coin size={13} />
            <span className="sr-only">{lockerMessages.coins}</span>
          </span>,
          ownedEdge,
          toGetPreviewLook,
        );
      case "level":
      case "achievement":
        return tile(
          id,
          <span className="inline-flex items-center gap-1 text-[11px] leading-none font-semibold text-ludo-ink-muted">
            <Lock size={12} strokeWidth={2.4} className="flex-none" aria-hidden />
            {lockerMessages.locked}
          </span>,
          lockedEdge,
          toGetPreviewLook,
        );
    }
  };

  // What can be done with what's selected.
  const callToAction = () => {
    const look = "flex items-center justify-center gap-1.5";
    switch (selectedToGet?.unlock.type) {
      case "price":
        // Buying isn't built yet (#87).
        return <Button variant="solid" className={look} disabled>{lockerMessages.comingSoon}</Button>;
      case "level":
        return (
          <Button variant="solid" className={look} disabled>
            <Lock size={18} strokeWidth={2.4} className="flex-none" aria-hidden />
            {lockerMessages.reachLevel(selectedToGet.unlock.level)}
          </Button>
        );
      case "achievement":
        return (
          <Button variant="solid" className={look} disabled>
            <Lock size={18} strokeWidth={2.4} className="flex-none" aria-hidden />
            {lockerMessages.earnedBy(selectedToGet.unlock.achievement)}
          </Button>
        );
      case undefined:
        if (selected === worn) {
          return <Button variant="solid" className={look} disabled>{lockerMessages.equipped}</Button>;
        }
        return (
          <Button variant="solid" className={look} disabled={wearingNow} onClick={() => wear(selected)}>
            {selected === null ? lockerMessages.wearDefault[part] : lockerMessages.equip(name(selected))}
          </Button>
        );
    }
  };

  const heading = (text: string) => (
    <h3 className="m-0 mt-1 text-xs font-bold tracking-[0.1em] text-ludo-ink-muted uppercase">{text}</h3>
  );

  return (
    <dialog
      ref={ref}
      className="ludo-dialog mx-auto mt-auto mb-0 w-full max-w-[430px] rounded-t-[28px] bg-ludo-card px-[18px] pt-2.5
        text-left font-ludo-ui text-ludo-ink motion-safe:animate-ludo-sheet-in xl:m-auto xl:rounded-[22px]
        xl:px-5 xl:pt-6 xl:shadow-[0_20px_50px_rgba(0,0,0,0.5)] xl:motion-safe:animate-none"
      aria-labelledby={titleId}
      onClick={closeOnScrimTap}
      onScroll={(event) => setContentBelow(hasContentBelow(event.currentTarget))}
      onClose={() => {
        setPicked(undefined);
        setFailed(false);
      }}
    >
      <div ref={contentRef} className="flex flex-col gap-3">
        {/* The sheet's handle, which a card on desktop doesn't have. */}
        <span className="h-1 w-10 self-center rounded-sm bg-ludo-board-line xl:hidden" aria-hidden />
        <h2 id={titleId} className="m-0 font-ludo-display text-2xl font-normal">{lockerMessages.parts[part]}</h2>
        {heading(lockerMessages.yours)}
        <div className="grid grid-cols-3 gap-2">{ownedIn(part, locker).map(ownedTile)}</div>
        {toGet.length > 0 && (
          <>
            {heading(lockerMessages.moreToGet)}
            <div className="grid grid-cols-3 gap-2">{toGet.map(toGetTile)}</div>
          </>
        )}
        {/* Stuck to the bottom of the sheet while its tiles scroll under it, blurred, as BottomBar.tsx is to a screen's:
            16px above and below, across the sheet's full width, with its sides in line with the tiles. Pulled up by the
            gap above it, so its own padding is all there is between them. A soft shadow while tiles are under it. */}
        <div
          className={`sticky bottom-0 -mx-4.5 -mt-3 flex flex-col gap-2.5 bg-ludo-card/60 px-4.5 py-4 backdrop-blur-md
            transition-shadow xl:-mx-5 xl:px-5 ${contentBelow ? "shadow-[0_-6px_14px_-6px_rgba(0,0,0,0.22)]" : ""}`}
        >
          {failed && <p className="m-0 text-sm text-ludo-ink-muted" role="alert">{lockerMessages.failed}</p>}
          {callToAction()}
        </div>
      </div>
    </dialog>
  );
}
