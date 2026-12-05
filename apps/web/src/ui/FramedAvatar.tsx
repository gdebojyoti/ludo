import type { ComponentProps } from "react";
import Avatar, { baseColours } from "./Avatar";
import ProfileFrame, { hasFrameArt } from "./ProfileFrame";

interface Props extends Omit<ComponentProps<typeof Avatar>, "colours" | "art"> {
  /** The Avatar the Player's Account has equipped, by its id; null or undefined for none, or a Guest. */
  avatar: string | null | undefined;
  /** The Profile frame the Player's Account has equipped, by its id; null or undefined for none, or a Guest. */
  profileFrame: string | null | undefined;
}

// A Player's whole avatar, as the Start screen and every screen of a Game show it: in its base colour, as every avatar
// is outside a Seat's colour, the Avatar their Account has equipped, or their initial, in the Profile frame it has
// equipped, laid a little past its edges, so the avatar is nine tenths of it, as on Profiles, and square while framed.
// Its size, and the rest of its look, are the avatar's own, from its className. Whose Seat is whose shows elsewhere, by
// the Yard beside a card, or a bar down a row.
export default function FramedAvatar({ avatar, profileFrame, className = "size-9 text-[15px]", ...props }: Props) {
  const framed = hasFrameArt(profileFrame);
  return (
    <span className="relative flex flex-none">
      <Avatar
        {...props}
        art={avatar ?? null}
        colours={baseColours}
        className={`${className} ${framed ? "rounded-none! border-none!" : ""}`}
      />
      {framed && profileFrame && (
        <span className="pointer-events-none absolute inset-[-5.5%]">
          <ProfileFrame cosmeticId={profileFrame} />
        </span>
      )}
    </span>
  );
}
