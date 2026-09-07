import type { Form, Transition } from '../domain/types';

export interface PlaybackClockOptions {
  speed?: number;
  isLoopingMovement?: boolean;
}

export class PlaybackClock {
  private form: Form;
  private transitionsMap: Map<string, Transition>;

  // High-frequency runtime clock state
  public currentTime: number = 0;
  public totalDuration: number = 0;
  public speed: number = 1.0;
  public isPlaying: boolean = false;
  public isLoopingMovement: boolean = false;

  // Movement timing lookup cache
  private movementOffsets: Array<{
    movementIndex: number;
    startTime: number;
    duration: number;
    endTime: number;
  }> = [];

  constructor(
    form: Form,
    transitionsMap: Map<string, Transition>,
    options: PlaybackClockOptions = {}
  ) {
    this.form = form;
    this.transitionsMap = transitionsMap;
    this.speed = options.speed ?? 1.0;
    this.isLoopingMovement = options.isLoopingMovement ?? false;
    this.recalculateDurations();
  }

  public setForm(form: Form, transitionsMap: Map<string, Transition>) {
    this.form = form;
    this.transitionsMap = transitionsMap;
    this.recalculateDurations();
    this.currentTime = 0;
  }

  private recalculateDurations() {
    this.movementOffsets = [];
    let acc = 0;
    for (let i = 0; i < (this.form.movements || []).length; i++) {
      const mov = this.form.movements[i];
      const trans = this.transitionsMap.get(mov.transitionId);
      const dur = trans ? trans.durationSeconds : 1.0;
      this.movementOffsets.push({
        movementIndex: i,
        startTime: acc,
        duration: dur,
        endTime: acc + dur,
      });
      acc += dur;
    }
    this.totalDuration = Math.max(0.001, acc);
  }

  /**
   * Advances clock by deltaSeconds * speed, carrying overshoot across boundaries.
   */
  public tick(deltaSeconds: number): {
    currentTime: number;
    movementIndex: number;
    hasCompletedForm: boolean;
    hasLoopedMovement: boolean;
  } {
    if (!this.isPlaying) {
      const currentIdx = this.getMovementIndexAtTime(this.currentTime);
      return {
        currentTime: this.currentTime,
        movementIndex: currentIdx,
        hasCompletedForm: false,
        hasLoopedMovement: false,
      };
    }

    const advance = deltaSeconds * this.speed;
    let nextTime = this.currentTime + advance;
    let hasCompletedForm = false;
    let hasLoopedMovement = false;

    const currentInterval = this.getMovementIntervalAtTime(this.currentTime);

    if (this.isLoopingMovement && currentInterval) {
      if (nextTime >= currentInterval.endTime) {
        // Carry overshoot to beginning of looped movement
        const overshoot = nextTime - currentInterval.endTime;
        nextTime = currentInterval.startTime + (overshoot % currentInterval.duration);
        hasLoopedMovement = true;
      }
    } else {
      if (nextTime >= this.totalDuration) {
        nextTime = this.totalDuration;
        this.isPlaying = false;
        hasCompletedForm = true;
      }
    }

    this.currentTime = nextTime;
    const movementIndex = this.getMovementIndexAtTime(this.currentTime);

    return {
      currentTime: this.currentTime,
      movementIndex,
      hasCompletedForm,
      hasLoopedMovement,
    };
  }

  public play() {
    if (this.currentTime >= this.totalDuration) {
      this.currentTime = 0;
    }
    this.isPlaying = true;
  }

  public pause() {
    this.isPlaying = false;
  }

  public togglePlay() {
    if (this.isPlaying) {
      this.pause();
    } else {
      this.play();
    }
  }

  public setSpeed(speed: number) {
    this.speed = Math.max(0.1, Math.min(3.0, speed));
  }

  public seek(timeSeconds: number) {
    this.currentTime = Math.max(0, Math.min(this.totalDuration, timeSeconds));
  }

  /**
   * Step inspection: defaults to the reviewed ending pose for inspection,
   * or starts at beginning if specified.
   */
  public seekToMovement(index: number, atEnd = true) {
    if (index < 0 || index >= this.movementOffsets.length) return;
    const interval = this.movementOffsets[index];
    this.currentTime = atEnd ? interval.endTime - 0.0001 : interval.startTime;
  }

  public nextMovement() {
    const curIdx = this.getMovementIndexAtTime(this.currentTime);
    if (curIdx < this.movementOffsets.length - 1) {
      this.seekToMovement(curIdx + 1, false);
    }
  }

  public prevMovement() {
    const curIdx = this.getMovementIndexAtTime(this.currentTime);
    if (curIdx > 0) {
      this.seekToMovement(curIdx - 1, false);
    } else {
      this.seek(0);
    }
  }

  public getMovementIndexAtTime(time: number): number {
    const interval = this.getMovementIntervalAtTime(time);
    return interval ? interval.movementIndex : 0;
  }

  public getMovementIntervalAtTime(time: number) {
    for (let i = 0; i < this.movementOffsets.length; i++) {
      const interval = this.movementOffsets[i];
      if (time >= interval.startTime && (time < interval.endTime || i === this.movementOffsets.length - 1)) {
        return interval;
      }
    }
    return this.movementOffsets[0];
  }
}
