export class FakeDocSnapshot {
  constructor(
    public readonly id: string,
    public readonly ref: FakeDocRef,
    private readonly raw: Record<string, unknown> | undefined,
  ) {}

  get exists(): boolean {
    return this.raw !== undefined;
  }

  data(): Record<string, unknown> | undefined {
    return this.raw ? { ...this.raw } : undefined;
  }
}

export class FakeDocRef {
  constructor(
    private readonly store: Map<string, Record<string, unknown>>,
    public readonly path: string,
    public readonly id: string,
  ) {}

  collection(sub: string): FakeCollectionRef {
    return new FakeCollectionRef(this.store, `${this.path}/${sub}`);
  }

  async get(): Promise<FakeDocSnapshot> {
    return new FakeDocSnapshot(this.id, this, this.store.get(this.path));
  }

  async set(data: Record<string, unknown>, opts?: { merge?: boolean }): Promise<void> {
    const existing = opts?.merge ? this.store.get(this.path) ?? {} : {};
    this.store.set(this.path, { ...existing, ...data });
  }

  async update(data: Record<string, unknown>): Promise<void> {
    const existing = this.store.get(this.path);
    if (!existing) throw new Error(`Missing doc: ${this.path}`);
    this.store.set(this.path, { ...existing, ...data });
  }

  async delete(): Promise<void> {
    this.store.delete(this.path);
  }
}

interface Filter {
  field: string;
  op: string;
  value: unknown;
}

export class FakeQuery {
  constructor(
    protected readonly store: Map<string, Record<string, unknown>>,
    protected readonly colPath: string,
    protected readonly filters: Filter[] = [],
    protected readonly maxResults?: number,
  ) {}

  where(field: string, op: string, value: unknown): FakeQuery {
    return new FakeQuery(this.store, this.colPath, [...this.filters, { field, op, value }], this.maxResults);
  }

  limit(n: number): FakeQuery {
    return new FakeQuery(this.store, this.colPath, this.filters, n);
  }

  orderBy(): FakeQuery {
    return this;
  }

  async get() {
    const prefix = `${this.colPath}/`;
    const docs: FakeDocSnapshot[] = [];
    for (const [path, data] of this.store.entries()) {
      if (!path.startsWith(prefix)) continue;
      const rest = path.slice(prefix.length);
      if (rest.includes('/')) continue;
      const matches = this.filters.every((f) => {
        const val = data[f.field];
        if (f.op === '==') return val === f.value;
        if (f.op === '>=') return (val as number) >= (f.value as number);
        if (f.op === '<=') return (val as number) <= (f.value as number);
        if (f.op === '<') return (val as number) < (f.value as number);
        if (f.op === '>') return (val as number) > (f.value as number);
        if (f.op === 'in') return Array.isArray(f.value) && f.value.includes(val);
        return true;
      });
      if (matches) {
        docs.push(new FakeDocSnapshot(rest, new FakeDocRef(this.store, path, rest), data));
      }
    }
    const sliced = this.maxResults !== undefined ? docs.slice(0, this.maxResults) : docs;
    return {
      empty: sliced.length === 0,
      size: sliced.length,
      docs: sliced,
    };
  }
}

export class FakeCollectionRef extends FakeQuery {
  private seq = 0;

  constructor(store: Map<string, Record<string, unknown>>, colPath: string) {
    super(store, colPath);
  }

  doc(id?: string): FakeDocRef {
    const docId = id ?? `auto_${++this.seq}_${Math.random().toString(36).slice(2, 8)}`;
    return new FakeDocRef(this.store, `${this.colPath}/${docId}`, docId);
  }
}

export class FakeFirestore {
  public readonly store = new Map<string, Record<string, unknown>>();

  collection(name: string): FakeCollectionRef {
    return new FakeCollectionRef(this.store, name);
  }

  async runTransaction<T>(fn: (tx: {
    get: (ref: FakeDocRef | FakeQuery) => Promise<unknown>;
    set: (ref: FakeDocRef, data: Record<string, unknown>, opts?: { merge?: boolean }) => void;
    update: (ref: FakeDocRef, data: Record<string, unknown>) => void;
    delete: (ref: FakeDocRef) => void;
  }) => Promise<T>): Promise<T> {
    const tx = {
      get: (ref: FakeDocRef | FakeQuery) => ref.get(),
      set: (ref: FakeDocRef, data: Record<string, unknown>, opts?: { merge?: boolean }) => {
        void ref.set(data, opts);
      },
      update: (ref: FakeDocRef, data: Record<string, unknown>) => {
        void ref.update(data);
      },
      delete: (ref: FakeDocRef) => {
        void ref.delete();
      },
    };
    return fn(tx);
  }

  batch() {
    const ops: (() => Promise<void>)[] = [];
    return {
      delete: (ref: FakeDocRef) => ops.push(() => ref.delete()),
      set: (ref: FakeDocRef, data: Record<string, unknown>) => ops.push(() => ref.set(data)),
      update: (ref: FakeDocRef, data: Record<string, unknown>) => ops.push(() => ref.update(data)),
      commit: async () => {
        for (const op of ops) await op();
      },
    };
  }
}

export function createMockRes() {
  const res = {
    statusCode: 200,
    headers: {} as Record<string, string | string[]>,
    body: undefined as unknown,
    setHeader(name: string, value: string | string[]) {
      this.headers[name.toLowerCase()] = value;
      return this;
    },
    getHeader(name: string) {
      return this.headers[name.toLowerCase()];
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return res;
}
