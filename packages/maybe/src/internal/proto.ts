import type { Maybe, MaybeMethods } from "../maybe.js";

/**
 * `util.inspect` / `Bun.inspect` / `console.log` hook: render `Ok(1)` instead of dumping the class
 * name and every prototype method. Symbol-keyed, so it adds no enumerable field and JSON is unchanged.
 */
const INSPECT = Symbol.for("nodejs.util.inspect.custom");
type Inspect = (value: unknown, options?: unknown) => string;

/**
 * Live carrier classes. `_tag` and `value` are own enumerable fields, so JSON
 * and `structuredClone` see plain data; every method lives on the prototype
 * and is therefore non-enumerable. Internal only: build carriers with
 * `some` / `none`.
 */
class SomeImpl<T> implements MaybeMethods<T> {
  readonly _tag: "Some";
  readonly value: T;
  // explicit assignment order keeps `_tag` first, so JSON key order matches the plain-data shape
  constructor(value: T) {
    this._tag = "Some";
    this.value = value;
  }
  [INSPECT](_depth: number, options: unknown, inspect: Inspect): string {
    return `Some(${inspect(this.value, options)})`;
  }
  map<U>(fn: (value: T) => U): Maybe<U> {
    return new SomeImpl(fn(this.value));
  }
  flatMap<U>(fn: (value: T) => Maybe<U>): Maybe<U> {
    return fn(this.value);
  }
  andThen<U>(fn: (value: T) => Maybe<U>): Maybe<U> {
    return fn(this.value);
  }
  match<U>(onSome: (value: T) => U, _onNone: () => U): U {
    return onSome(this.value);
  }
  unwrapOr<U>(_defaultValue: U): T | U {
    return this.value;
  }
  tap(fn: (value: T) => void): Maybe<T> {
    fn(this.value);
    return this;
  }
  tapNone(_fn: () => void): Maybe<T> {
    return this;
  }
  orElse<U>(_fn: () => Maybe<U>): Maybe<T | U> {
    return this;
  }
  filter<S extends T>(pred: (value: T) => value is S): Maybe<S>;
  filter(pred: (value: T) => boolean): Maybe<T>;
  filter(pred: (value: T) => boolean): Maybe<T> {
    return pred(this.value) ? this : newNone<T>();
  }
}

class NoneImpl<T> implements MaybeMethods<T> {
  readonly _tag: "None";
  constructor() {
    this._tag = "None";
  }
  [INSPECT](): string {
    return "None";
  }
  map<U>(_fn: (value: T) => U): Maybe<U> {
    return newNone<U>();
  }
  flatMap<U>(_fn: (value: T) => Maybe<U>): Maybe<U> {
    return newNone<U>();
  }
  andThen<U>(_fn: (value: T) => Maybe<U>): Maybe<U> {
    return newNone<U>();
  }
  match<U>(_onSome: (value: T) => U, onNone: () => U): U {
    return onNone();
  }
  unwrapOr<U>(defaultValue: U): T | U {
    return defaultValue;
  }
  tap(_fn: (value: T) => void): Maybe<T> {
    return this;
  }
  tapNone(fn: () => void): Maybe<T> {
    fn();
    return this;
  }
  orElse<U>(fn: () => Maybe<U>): Maybe<T | U> {
    return fn();
  }
  filter<S extends T>(pred: (value: T) => value is S): Maybe<S>;
  filter(pred: (value: T) => boolean): Maybe<T>;
  filter(_pred: (value: T) => boolean): Maybe<T> {
    return this;
  }
}

export const newSome = <T>(value: T): Maybe<T> => new SomeImpl(value);
/**
 * `None` holds no data, so one frozen carrier serves them all. Each published
 * entry bundles its own copy: compare with `isNone`, not `===`.
 */
const NONE = Object.freeze(new NoneImpl<never>());
export const newNone = <T>(): Maybe<T> => NONE as Maybe<T>;
