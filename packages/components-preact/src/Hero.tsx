import type { HTMLAttributes } from "preact";
import { classNames } from "./classNames.js";
import { Container, type ContainerSize } from "./Container.js";
import type { ComponentChildren } from "./runtime.js";
import { useValue, type MaybeSignal } from "./signals.js";

export type HeroSize = "full" | "compact";
export type HeroAlign = "center" | "start";

export type HeroProps = Omit<HTMLAttributes<HTMLElement>, "class" | "className" | "title"> & {
  size?: HeroSize;
  image?: string;
  overlay?: MaybeSignal<boolean>;
  title?: MaybeSignal<string>;
  headingLevel?: 1 | 2;
  subtitle?: MaybeSignal<string>;
  align?: HeroAlign;
  width?: ContainerSize;
  contentWidth?: ContainerSize;
  scrollCue?: MaybeSignal<boolean>;
  scrollCueHref?: string;
  scrollCueLabel?: string;
  leading?: ComponentChildren;
  actions?: ComponentChildren;
  children?: ComponentChildren;
  as?: string;
  class?: MaybeSignal<string>;
  className?: MaybeSignal<string>;
};

export function Hero({
  size = "full",
  image,
  overlay = true,
  title,
  headingLevel = 1,
  subtitle,
  align = size === "compact" ? "start" : "center",
  width = "lg",
  contentWidth = "xl",
  scrollCue = false,
  scrollCueHref,
  scrollCueLabel = "Faire défiler",
  leading,
  actions,
  children,
  as = "section",
  class: extraClass,
  className,
  ...rest
}: HeroProps) {
  const Tag: any = as;
  const Heading = headingLevel === 2 ? "h2" : "h1";
  const heading = useValue(title);
  const description = useValue(subtitle);
  const hasIntro = leading || heading || description || actions;
  const showOverlay = useValue(overlay);
  const showCue = useValue(scrollCue);

  return (
    <Tag
      {...rest}
      className={classNames("st-hero", `st-hero--${size}`, `st-hero--align-${align}`, extraClass, className)}
    >
      <div className="st-hero__backdrop" aria-hidden="true">
        {image ? (
          <img
            className="st-hero__image"
            src={image}
            alt=""
            decoding="async"
            fetchPriority={size === "full" ? "high" : undefined}
          />
        ) : null}
        {showOverlay ? <div className="st-hero__overlay" /> : null}
      </div>
      <div className="st-hero__inner">
        {hasIntro ? (
          <Container size={width}>
            <div className="st-hero__intro">
              {leading ? <div className="st-hero__leading">{leading}</div> : null}
              {heading ? <Heading className="st-hero__title">{heading}</Heading> : null}
              {description ? <p className="st-hero__subtitle">{description}</p> : null}
              {actions ? <div className="st-hero__actions">{actions}</div> : null}
            </div>
          </Container>
        ) : null}
        {children != null && children !== false ? (
          <Container size={contentWidth}>
            <div className="st-hero__content">{children}</div>
          </Container>
        ) : null}
      </div>
      {showCue ? (
        scrollCueHref ? (
          <a className="st-hero__scrollCue" href={scrollCueHref} aria-label={scrollCueLabel}>
            <span className="st-hero__scrollCueWheel" aria-hidden="true" />
          </a>
        ) : (
          <span className="st-hero__scrollCue" aria-hidden="true">
            <span className="st-hero__scrollCueWheel" />
          </span>
        )
      ) : null}
    </Tag>
  );
}

Hero.displayName = "Hero";
