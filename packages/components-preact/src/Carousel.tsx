import { useLayoutEffect, useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "./runtime.js";
import {
  carouselInitialIndex, carouselItemLabel, carouselLabels, carouselWaitingKey, mountCarousel,
} from "@sentropic/design-system-carousel-core";
import type {
  CarouselController, CarouselPresentationOptions, CarouselSlide,
} from "@sentropic/design-system-carousel-core";

export interface CarouselItem extends CarouselSlide {
  content?: ComponentChildren;
}

export interface CarouselProps extends CarouselPresentationOptions {
  label: string;
  items: readonly CarouselItem[];
  background?: ComponentChildren;
  details?: ComponentChildren;
  control?: { current: CarouselController | null };
}

export interface CarouselDotsProps {
  items: readonly string[];
  active: number;
  label: (index: number) => string;
  onChoose: (index: number) => void;
}

export function CarouselDots({ items, active, label, onChoose }: CarouselDotsProps) {
  return (
    <div className="st-carousel__dots">
      {items.map((id, index) => (
        <button key={id} type="button" aria-label={label(index)}
          aria-current={index === active ? "true" : undefined} onClick={() => onChoose(index)} />
      ))}
    </div>
  );
}

export function Carousel(props: CarouselProps) {
  const { label, items, background, details, labels = carouselLabels } = props;
  const track = useRef<HTMLDivElement>(null);
  const mounted = useRef<ReturnType<typeof mountCarousel> | null>(null);
  const latest = useRef(props);
  const previousList = useRef(props.listKey);
  const [active, setActive] = useState(() => carouselInitialIndex(items.length, props.index));
  latest.current = props;
  const staged = background != null && props.stageAvailable !== false;
  const instant = Boolean(props.instant || props.stageAvailable === false);
  const waitingKey = carouselWaitingKey(items, staged, props.waiting, props.holdDelay);
  const layout = JSON.stringify(items.map(item => item.id));
  const loop = props.loop && items.length > 1;
  const name = (index: number) => carouselItemLabel(items, index, labels);

  useLayoutEffect(() => {
    if (!track.current) return;
    const instance = mountCarousel(track.current, () => {
      const current = latest.current;
      return {
        ...current,
        staged: current.background != null && current.stageAvailable !== false,
        instant: current.instant || current.stageAvailable === false,
        disabled: index => Boolean(current.items[index]?.lockedReason || current.disabled?.(index)),
        onSettle: index => {
          setActive(index);
          current.onSettle?.(index);
        },
      };
    });
    mounted.current = instance;
    return () => {
      instance.destroy();
      mounted.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    const controller = mounted.current?.controller;
    if (!props.control || !controller) return;
    const ref = props.control;
    ref.current = controller;
    return () => { if (ref.current === controller) ref.current = null; };
  }, [props.control]);

  useLayoutEffect(() => { mounted.current?.refresh(); }, [layout]);
  useLayoutEffect(() => {
    if (previousList.current === props.listKey) return;
    previousList.current = props.listKey;
    mounted.current?.controller.reset(carouselInitialIndex(items.length, props.index));
  }, [props.listKey, props.index, items.length]);
  useLayoutEffect(() => { mounted.current?.controller.syncMotion(); }, [instant, waitingKey]);

  return (
    <div className="st-carousel" role="group" aria-roledescription={labels.carousel} aria-label={label}>
      <div className="st-carousel__stage" data-stage={staged ? "3d" : "2d"}>
        {staged && <div className="st-carousel__background" aria-hidden="true">{background}</div>}
        <div className="st-carousel__track" ref={track} tabIndex={0} role="group" aria-label={label}>
          {items.map((item, index) => (
            <div className="st-carousel__item" key={item.id} data-carousel-id={item.id} role="group"
              aria-roledescription={labels.item} aria-label={name(index)}
              aria-hidden={index !== active || undefined}
              aria-disabled={Boolean(item.lockedReason || props.disabled?.(index)) || undefined}>
              {!staged && item.image && <img className="st-carousel__image" src={item.image.src} alt={item.image.alt} />}
              {item.content}
              {item.lockedReason && <p>{item.lockedReason}</p>}
            </div>
          ))}
        </div>
      </div>
      {details}
      {items.length > 1 && (
        <div className="st-carousel__controls">
          <button type="button" aria-label={labels.previous} disabled={!loop && active <= 0}
            onClick={() => mounted.current?.controller.previous()}><span aria-hidden="true">←</span></button>
          {props.dots !== false ? (
            <CarouselDots items={items.map(item => item.id)} active={active} label={name}
              onChoose={index => mounted.current?.controller.go(index)} />
          ) : <span aria-hidden="true">{active + 1} / {items.length}</span>}
          <button type="button" aria-label={labels.next} disabled={!loop && active >= items.length - 1}
            onClick={() => mounted.current?.controller.next()}><span aria-hidden="true">→</span></button>
        </div>
      )}
      <div className="st-carousel__announcement" aria-live="polite" aria-atomic="true">
        {items[active] ? name(active) : ""}
      </div>
    </div>
  );
}
