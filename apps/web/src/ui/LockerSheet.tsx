import { useId, useState, type ReactNode, type RefObject } from "react";
import { Check, Lock } from "lucide-react";
import type { LockerSnapshot } from "@ludo/shared";
import Avatar from "./Avatar";
import Button from "./Button";
import Coin from "./Coin";
import { closeOnScrimTap } from "./dialog";
import { nameOf, ownedIn, toGetIn, wornIn, type ItemToGet, type LockerPart, type OwnedItem } from "./locker";
import { lockerMessages } from "./messages";
import PlayerTitle from "./PlayerTitle";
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

// A sheet of the Locker (#86), opened from a row of the Profile's "Customise your look": on phones, a sheet that slides
// up from the bottom of the screen over a scrim, and on desktop, a card in the middle of the window, over the Profile's
// dialog. A tap on the scrim, outside it, closes it, as does Escape. It lists what the Player has for the part, from the
// default, with where each came from, and the first few of what they don't have yet, with what gets each. Tapping
// something they have wears it. Tapping something for sale picks it, and offers to buy it, which isn't built yet (#87).
export default function LockerSheet({ ref, part, playerName, locker, onWear }: Props) {
  const titleId = useId();
  // The one for sale the Player tapped, by its id, and whether the last change failed.
  const [picked, setPicked] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [wearingNow, setWearingNow] = useState(false);
  const worn = wornIn(part, locker);
  const avatar = locker.equipped.avatar ?? null;
  const toGet = toGetIn(part, locker);
  const pickedItem = toGet.find(({ id }) => id === picked);

  const wear = async (id: string | null) => {
    if (id === worn || wearingNow) return;
    setPicked(null);
    setWearingNow(true);
    setFailed(!await onWear(id));
    setWearingNow(false);
  };

  // What it looks like, on the page's colour: an avatar, in the viewer's own colour, in or out of its frame, or a Title.
  const preview = (id: string | null) => {
    switch (part) {
      case "title":
        return id !== null && (
          <PlayerTitle
            title={nameOf(part, id) ?? ""}
            className="line-clamp-2 px-1.5 text-center text-[10px] text-ludo-accent-light"
          />
        );
      case "avatar":
        return <Avatar playerName={playerName} art={id} colours={seatView(0)} className="size-10 text-base" />;
      case "profileFrame":
        return (
          <span className="relative flex size-13 items-center justify-center">
            <Avatar
              playerName={playerName}
              art={avatar}
              colours={seatView(0)}
              className={`size-10 text-base ${framedAvatarLook(id)}`}
            />
            {id !== null && <ProfileFrame cosmeticId={id} />}
          </span>
        );
    }
  };

  const name = (id: string | null) => (id === null ? lockerMessages.defaults[part] : nameOf(part, id) ?? "");

  const tile = (id: string | null, under: ReactNode, look: string, previewLook = "bg-ludo-page") => (
    <>
      <span className={`flex h-15 items-center justify-center rounded-[10px] ${previewLook}`}>{preview(id)}</span>
      <span className="text-[13px] leading-tight font-semibold wrap-anywhere">{name(id)}</span>
      <span className={`flex min-h-[22px] items-center ${look}`}>{under}</span>
    </>
  );

  const ownedTile = ({ id, origin }: OwnedItem) => {
    const isWorn = id === worn;
    const under = () => {
      if (isWorn) {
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
    return (
      <button
        key={id ?? "default"}
        type="button"
        aria-pressed={isWorn}
        disabled={wearingNow}
        className={`flex min-w-0 cursor-pointer flex-col gap-[7px] rounded-[14px] bg-ludo-card-raised text-left ${
          isWorn ? "border-2 border-ludo-accent-shade p-2" : "border border-ludo-board-line p-[9px]"
        }`}
        onClick={() => wear(id)}
      >
        {tile(id, under(), "text-[11px] text-ludo-ink-muted")}
      </button>
    );
  };

  const toGetTile = ({ id, unlock }: ItemToGet) => {
    const lockedBy = (text: string) => (
      <span className="inline-flex items-center gap-1 text-[11px] leading-[1.3] font-semibold text-ludo-ink-muted">
        <Lock size={12} strokeWidth={2.4} className="flex-none" aria-hidden />
        {text}
      </span>
    );
    // A Level or an Achievement can't be bought, so it isn't picked.
    if (unlock.type !== "price") {
      return (
        <div
          key={id}
          className="flex min-w-0 flex-col gap-[7px] rounded-[14px] border-[1.5px] border-dashed border-ludo-line
            bg-ludo-card-raised p-[8.5px]"
        >
          {tile(
            id,
            lockedBy(
              unlock.type === "level"
                ? lockerMessages.level(unlock.level)
                : lockerMessages.earnedBy(unlock.achievement),
            ),
            "",
            "bg-[color-mix(in_srgb,var(--color-ludo-page)_90%,white)]",
          )}
        </div>
      );
    }
    const isPicked = id === picked;
    return (
      <button
        key={id}
        type="button"
        aria-pressed={isPicked}
        className={`flex min-w-0 cursor-pointer flex-col gap-[7px] rounded-[14px] bg-ludo-card-raised text-left ${
          isPicked ? "border-2 border-ludo-ink p-2" : "border border-ludo-board-line p-[9px]"
        }`}
        onClick={() => setPicked(isPicked ? null : id)}
      >
        {tile(
          id,
          <span className="inline-flex items-center gap-1 text-xs font-bold">
            {lockerMessages.price(unlock.price)}
            <Coin size={13} />
            <span className="sr-only">{lockerMessages.coins}</span>
          </span>,
          "",
          "bg-[color-mix(in_srgb,var(--color-ludo-page)_90%,white)]",
        )}
      </button>
    );
  };

  const heading = (text: string) => (
    <h3 className="m-0 mt-1 text-xs font-bold tracking-[0.1em] text-ludo-ink-muted uppercase">{text}</h3>
  );

  return (
    <dialog
      ref={ref}
      className="ludo-dialog mx-auto mt-auto mb-0 w-full max-w-[430px] rounded-t-[28px] bg-ludo-card px-[18px] pt-2.5
        pb-6 text-left font-ludo-ui text-ludo-ink motion-safe:animate-ludo-sheet-in xl:m-auto xl:rounded-[22px]
        xl:px-5 xl:pt-6 xl:shadow-[0_20px_50px_rgba(0,0,0,0.5)] xl:motion-safe:animate-none"
      aria-labelledby={titleId}
      onClick={closeOnScrimTap}
      onClose={() => {
        setPicked(null);
        setFailed(false);
      }}
    >
      <div className="flex flex-col gap-3">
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
        {failed && <p className="m-0 text-sm text-ludo-ink-muted" role="alert">{lockerMessages.failed}</p>}
        {/* Buying isn't built yet (#87), so it does nothing. */}
        {pickedItem?.unlock.type === "price" && (
          <Button variant="solid" className="mt-1 flex items-center justify-center gap-1.5">
            {lockerMessages.buy(name(pickedItem.id), pickedItem.unlock.price)}
            <Coin size={18} />
            <span className="sr-only">{lockerMessages.coins}</span>
          </Button>
        )}
      </div>
    </dialog>
  );
}
