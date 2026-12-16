/**
 * 仅为 check-project 中的行为测试提供 cc 引擎替身，不代表真实渲染验收。
 * Creator 工程不引用这个文件。isBrowser 保持 false，用来覆盖预览里 sys.isBrowser 不准的情况。
 */
export const sys = {
  isBrowser: false,
  isNative: false,
  platform: "native",
  os: "Android",
  languageCode: "zh-CN",
  Platform: {
    MOBILE_BROWSER: "mobile-browser",
    DESKTOP_BROWSER: "desktop-browser",
    ANDROID: "android",
    IOS: "ios",
  },
  getSafeAreaRect(): { x: number; y: number; width: number; height: number } {
    return { x: 0, y: 0, width: 0, height: 0 };
  },
};

/** 模拟资源引用拥有关系，不模拟引擎内存和依赖卸载。 */
export class Asset {
  /** 测试中当前持有者数量。 */
  refCount = 0;
  /** 添加测试持有者并返回资源。 */
  addRef(): this { this.refCount++; return this; }
  /** 释放一个测试持有者。 */
  decRef(): this { this.refCount--; return this; }
}

export class Texture2D extends Asset {}
export class TextAsset extends Asset {}
export class ParticleAsset extends Asset {}

export class JsonAsset extends Asset {
  json: object | null = null;
}

/** 配置包测试使用的二进制资产；只模拟公开buffer读取与引用，不模拟真实引擎解码。 */
export class BufferAsset extends Asset {
  /** 测试读取到的原始包字节，由加载夹具明确写入。 */
  public data = new ArrayBuffer(0);

  /** 和Creator的公开BufferAsset.buffer接口一致，返回当前测试原始字节。 */
  public buffer(): ArrayBuffer {
    return this.data;
  }
}

/** 只读列表裁剪测试使用的矩形，不模拟真实引擎坐标变换或绘制。 */
export class Rect {
  /** 保存测试矩形的原点和尺寸，单位与调用方传入坐标一致。
   * @param x 左边界
   * @param y 下边界
   * @param width 矩形宽度
   * @param height 矩形高度
   */
  constructor(public x = 0, public y = 0, public width = 0, public height = 0) {}

  /** 两个矩形边缘接触也视为相交，与可视行保留边界一致。 */
  intersects(other: Rect): boolean {
    return this.x + this.width >= other.x && other.x + other.width >= this.x
      && this.y + this.height >= other.y && other.y + other.height >= this.y;
  }
}

export const KeyCode = { F9: 120, BACKQUOTE: 192 };

export const Input = { EventType: { KEY_DOWN: "keydown", KEY_UP: "keyup" } };

export const input = {
  on(_type: string, _callback: (event: { keyCode: number }) => void, _target?: unknown): void {},
  off(_type: string, _callback: (event: { keyCode: number }) => void, _target?: unknown): void {},
};

export const resources = {
  load(_path: string, _type: unknown, cb: (err: Error | null, asset: unknown) => void): void {
    cb(new Error("skeleton-check 不读 resources"), null);
  },
};

/**
 * 下面只给 backpack-view-check 跑视图。
 * 不是引擎。skeleton-check 不经过这些类。
 */

type Listener = (...args: unknown[]) => void;

/** 节点测试替身保存原回调及接收者；与Creator的on/off第三参保持一致，不在业务代码补bind。 */
interface NodeListener {
  /** 登记时的原函数，用于准确撤销，不使用丢失原函数身份的包装器。 */
  callback: Listener;
  /** 回调执行时的this，undefined表示未指定接收者。 */
  target: unknown;
  /** true在本次派发前移除，重入emit时也只调用一次。 */
  once: boolean;
}

/** 检查里核对失败打开有没有留下壳。游戏包不引用这个文件。 */
export const createdNodes: Node[] = [];

export const Enum = (value: unknown) => value;
export const CCObject = { Flags: { DontSave: 8, EditorOnly: 16 } };

export const _decorator = {
  executeInEditMode: (ctor: any) => ctor,
  ccclass(_name?: string): ClassDecorator {
    return (ctor) => ctor;
  },
  property(..._args: unknown[]): any {
    // Support both @property and @property(Type), as the engine does. Returning a
    // decorator from the bare form makes transpiled fields accidentally read-only.
    if (_args.length >= 2 && (typeof _args[1] === "string" || typeof _args[1] === "symbol")) return;
    return () => undefined;
  },
};

export class Color {
  static WHITE = new Color(255, 255, 255, 255);
  r: number;
  g: number;
  b: number;
  a: number;
  constructor(r = 255, g = 255, b = 255, a = 255) {
    this.r = r;
    this.g = g;
    this.b = b;
    this.a = a;
  }
}

export class Component {
  node: Node | null = null;
  isValid = true;
  enabled = true;
  onLoad(): void {}
}

export class Node {
  static EventType = {
    TOUCH_START: "touch-start",
    TOUCH_MOVE: "touch-move",
    TOUCH_END: "touch-end",
    TOUCH_CANCEL: "touch-cancel",
    NODE_DESTROYED: "node-destroyed",
    CHILD_ADDED: "child-added",
    ACTIVE_IN_HIERARCHY_CHANGED: "active-in-hierarchy-changed",
    SIZE_CHANGED: "size-changed",
    TRANSFORM_CHANGED: "transform-changed",
  };

  name: string;
  hideFlags = 0;
  eulerAngles = { x: 0, y: 0, z: 0 };
  getPathInHierarchy(): string { return this.parent ? this.parent.getPathInHierarchy() + "/" + this.name : this.name; }
  layer = 0;
  active = true;
  isValid = true;
  position = { x: 0, y: 0, z: 0 };
  scale = { x: 1, y: 1, z: 1 };
  scene: { getChildByName(name: string): Node | null } | null = null;
  private parentNode: Node | null = null;
  private childNodes: Node[] = [];
  private components: Component[] = [];
  /** 事件名到节点监听；按原函数及target去重，关闭时只解除对应页面的监听。 */
  private listeners = new Map<string, NodeListener[]>();

  constructor(name?: string) {
    this.name = name || "";
    createdNodes.push(this);
  }

  get children(): Node[] {
    return this.childNodes;
  }

  get parent(): Node | null {
    return this.parentNode;
  }

  set parent(next: Node | null) {
    if (this.parentNode === next) return;
    if (this.parentNode) {
      const list = this.parentNode.childNodes;
      const index = list.indexOf(this);
      if (index >= 0) list.splice(index, 1);
    }
    this.parentNode = next;
    if (next) next.childNodes.push(this);
  }

  get activeInHierarchy(): boolean {
    let cur: Node | null = this;
    while (cur) {
      if (!cur.active) return false;
      cur = cur.parentNode;
    }
    return true;
  }

  getChildByPath(path: string): Node | null {
    let node: Node | null = this;
    for (const name of path.split("/")) {
      if (name) node = node?.getChildByName(name) || null;
    }
    return node;
  }

  getChildByName(name: string): Node | null {
    for (let i = 0; i < this.childNodes.length; i++) {
      if (this.childNodes[i].name === name) return this.childNodes[i];
    }
    return null;
  }

  addComponent<T extends Component>(type: new () => T): T {
    const comp = new type();
    comp.node = this;
    this.components.push(comp);
    if (typeof comp.onLoad === "function") comp.onLoad();
    return comp;
  }

  getComponent(type: new (...args: unknown[]) => Component): Component | null {
    for (let i = 0; i < this.components.length; i++) {
      const comp = this.components[i];
      if (typeof type === "string" ? comp.constructor.name === type : comp instanceof type || comp.constructor === type) return comp;
    }
    return null;
  }

  removeComponent(comp: Component): void {
    const index = this.components.indexOf(comp);
    if (index >= 0) this.components.splice(index, 1);
  }

  /** 模拟节点位移及变换通知，供虚拟列表覆盖原生滚动和程序跳转。 */
  setPosition(x: number, y?: number, z?: number): void {
    this.position = { x, y: y || 0, z: z || 0 };
    this.emit(Node.EventType.TRANSFORM_CHANGED);
  }

  setScale(x: number, y?: number, z?: number): void {
    this.scale = { x, y: typeof y === "number" ? y : x, z: typeof z === "number" ? z : 1 };
  }

  setSiblingIndex(index: number): void {
    const parent = this.parentNode;
    if (!parent) return;
    const list = parent.childNodes;
    const from = list.indexOf(this);
    if (from < 0) return;
    list.splice(from, 1);
    const at = Math.max(0, Math.min(index, list.length));
    list.splice(at, 0, this);
  }

  getSiblingIndex(): number {
    if (!this.parentNode) return 0;
    const index = this.parentNode.childNodes.indexOf(this);
    return index < 0 ? 0 : index;
  }

  /** 模拟Creator节点登记，保留target并按函数/接收者去重。 */
  on(type: string, callback: Listener, target?: unknown): void {
    const list = this.listeners.get(type) || [];
    if (list.some(row => row.callback === callback && row.target === target)) {
      return;
    }
    list.push({ callback, target, once: false });
    this.listeners.set(type, list);
  }

  /** 登记一次性节点回调，仍可用原函数及target在触发前撤销。 */
  once(type: string, callback: Listener, target?: unknown): void {
    const list = this.listeners.get(type) || [];
    if (!list.some(row => row.callback === callback && row.target === target)) {
      list.push({ callback, target, once: true });
      this.listeners.set(type, list);
    }
  }

  /** 仅移除匹配函数及target；不传函数时移除该节点对应事件的全部监听。 */
  off(type: string, callback?: Listener, target?: unknown): void {
    if (!callback) {
      this.listeners.delete(type);
      return;
    }
    const list = this.listeners.get(type);
    if (!list) return;
    const index = list.findIndex(row => row.callback === callback && row.target === target);
    if (index >= 0) list.splice(index, 1);
  }

  /** 对本轮监听快照派发并恢复this；一次性及派发中已撤销的监听不重复调用。 */
  emit(type: string, ...args: unknown[]): void {
    const list = (this.listeners.get(type) || []).slice();
    for (const row of list) {
      if (!this.listeners.get(type)?.includes(row)) {
        continue;
      }
      if (row.once) {
        this.off(type, row.callback, row.target);
      }
      row.callback.apply(row.target, args);
    }
  }

  removeFromParent(): void {
    this.parent = null;
  }

  destroy(): void {
    if (!this.isValid) return;
    this.isValid = false;
    const kids = this.childNodes.slice();
    this.emit(Node.EventType.NODE_DESTROYED);
    for (let i = 0; i < this.components.length; i++) this.components[i].isValid = false;
    for (let i = 0; i < kids.length; i++) kids[i].destroy();
    this.parent = null;
  }
}

export class UITransform extends Component {
  contentSize = { width: 0, height: 0 };
  get width(): number { return this.contentSize.width; }
  set width(value: number) { this.setContentSize(value, this.contentSize.height); }
  get height(): number { return this.contentSize.height; }
  set height(value: number) { this.setContentSize(this.contentSize.width, value); }
  _contentSize: { width: number; height: number } | null = null;
  anchorX = 0.5;
  anchorY = 0.5;
  anchorPoint = { x: 0.5, y: 0.5 };

  constructor() {
    super();
    this._contentSize = this.contentSize;
  }

  /** 模拟尺寸改变通知；虚拟列表依赖真实引擎的SIZE_CHANGED，尺寸不变时不重复派发。 */
  setContentSize(width: number | { width: number; height: number }, height?: number): void {
    if (typeof width === "object") { height = width.height; width = width.width; }
    const changed = this.contentSize.width !== width || this.contentSize.height !== height;
    this.contentSize.width = width;
    this.contentSize.height = height;
    if (!this._contentSize) this._contentSize = this.contentSize;
    this._contentSize.width = width;
    this._contentSize.height = height;
    if (changed) {
      this.node?.emit(Node.EventType.SIZE_CHANGED);
    }
  }

  setAnchorPoint(x: number, y: number): void {
    this.anchorX = x;
    this.anchorY = y;
    this.anchorPoint.x = x;
    this.anchorPoint.y = y;
  }
}

/** 启动测试导入咖啡馆预制体脚本时提供进度条组件类型，真实绘制由 Creator 验收。 */
export class ProgressBar extends Component {
  /** 当前进度比例，初始值与 Creator 组件一致。 */
  progress = 0.1;
}

export class Label extends Component {
  static get Overflow() { return Overflow; }
  string = "";
  fontSize = 20;
  lineHeight = 24;
  useSystemFont = true;
  font: unknown = null;
  fontFamily = "";
  overflow = 0;
  /** 供全局提示核对换行配置，不模拟真实字体的断行和测量。 */
  enableWrapText = true;
  isBold = false;
  horizontalAlign = 1;
  verticalAlign = 1;
  color = new Color();

  /** 渲染测量由具体用例设置尺寸夹具；替身不冒充Creator的真实排版结果。 */
  updateRenderData(_force = false): void {}
}

export class SpriteFrame {
  refCount = 0;
  addRef(): this { this.refCount++; return this; }
  decRef(): this { this.refCount--; return this; }
  originalSize = { width: 0, height: 0 };
}

/** 资源加载类型检查使用的图集占位；不模拟图集解析或视觉表现。 */
export class SpriteAtlas {}

export class Sprite extends Component {
  static SizeMode = { CUSTOM: 0, TRIMMED: 1, RAW: 2 };
  static Type = { SIMPLE: 0, SLICED: 1, TILED: 2, FILLED: 3 };
  static FillType = { HORIZONTAL: 0, VERTICAL: 1, RADIAL: 2 };
  type = 0;
  fillType = 0;
  fillStart = 0;
  fillRange = 0;
  color = new Color();
  grayscale = false;
  spriteFrame: SpriteFrame | null = null;
  sizeMode = 0;
}

export class Graphics extends Component {
  fillColor = new Color();
  clear(): void {}
  rect(_x: number, _y: number, _w: number, _h: number): void {}
  fill(): void {}
}

export class Mask extends Component {
  static Type = {
    GRAPHICS_RECT: 0,
    GRAPHICS_ELLIPSE: 1,
    GRAPHICS_STENCIL: 2,
    SPRITE_STENCIL: 3,
  };
  type = Mask.Type.GRAPHICS_RECT;
}

export class ScrollView extends Component {
  vertical = true;
  horizontal = false;
  inertia = true;
  elastic = true;
  cancelInnerEvents = true;
  content: Node | null = null;
  onEnable(): void {}
  onDisable(): void {}
  stopAutoScroll(): void {}
  getMaxScrollOffset(): Vec2 {
    const ui = this.content?.getComponent(UITransform) as UITransform;
    const port = this.content?.parent?.getComponent(UITransform) as UITransform;
    return new Vec2(Math.max(0,ui.width-port.width),Math.max(0,ui.height-port.height));
  }
  getScrollOffset(): Vec2 {
    if (!this.content) return new Vec2();
    const ui=this.content.getComponent(UITransform) as UITransform;
    const port=this.content.parent.getComponent(UITransform) as UITransform;
    return new Vec2(this.content.position.x-ui.width*ui.anchorX+port.width*port.anchorX,
      this.content.position.y+ui.height*(1-ui.anchorY)-port.height*(1-port.anchorY));
  }
  scrollToOffset(offset: Vec2,_time?: number): void {
    const ui=this.content.getComponent(UITransform) as UITransform;
    const port=this.content.parent.getComponent(UITransform) as UITransform;
    this.content.setPosition(-port.width*port.anchorX+ui.width*ui.anchorX-offset.x,
      port.height*(1-port.anchorY)-ui.height*(1-ui.anchorY)+offset.y,0);
  }
  scrollToTop(_time?: number): void { if(this.content) this.scrollToOffset(new Vec2()); }
}

/** Only the fixed-grid subset exercised by component checks. Real engine acceptance is separate. */
export class Layout extends Component {
  /** 列表覆写updateLayout时仍使用原生布局的失效标记，测试不模拟完整引擎帧循环。 */
  protected _layoutDirty = true;
  static Type={NONE:0,HORIZONTAL:1,VERTICAL:2,GRID:3};
  static ResizeMode={NONE:0,CONTAINER:1,CHILDREN:2};
  static AxisDirection={HORIZONTAL:0,VERTICAL:1};
  static HorizontalDirection={LEFT_TO_RIGHT:0,RIGHT_TO_LEFT:1};
  static VerticalDirection={BOTTOM_TO_TOP:0,TOP_TO_BOTTOM:1};
  static Constraint={NONE:0,FIXED_ROW:1,FIXED_COL:2};
  private _type = 0;
  get type() {return this._type;}
  set type(value) {this._type=value;}
  private _resizeMode = 0;
  get resizeMode() {return this._resizeMode;}
  set resizeMode(value) {this._resizeMode=value;}
  private _startAxis = 0;
  get startAxis() {return this._startAxis;}
  set startAxis(value) {this._startAxis=value;}
  private _constraint = 0;
  get constraint() {return this._constraint;}
  set constraint(value) {this._constraint=value;}
  private _constraintNum = 2;
  get constraintNum() {return this._constraintNum;}
  set constraintNum(value) {this._constraintNum=value;}
  private _cellSize = new Size(40,40);
  get cellSize() {return this._cellSize;}
  set cellSize(value) {this._cellSize=value;}
  private _affectedByScale = false;
  get affectedByScale() {return this._affectedByScale;}
  set affectedByScale(value) {this._affectedByScale=value;}
  private _horizontalDirection = 0;
  get horizontalDirection() {return this._horizontalDirection;}
  set horizontalDirection(value) {this._horizontalDirection=value;}
  private _verticalDirection = 1;
  get verticalDirection() {return this._verticalDirection;}
  set verticalDirection(value) {this._verticalDirection=value;}
  private _spacingX = 0;
  get spacingX() {return this._spacingX;}
  set spacingX(value) {this._spacingX=value;}
  private _spacingY = 0;
  get spacingY() {return this._spacingY;}
  set spacingY(value) {this._spacingY=value;}
  private _paddingTop = 0;
  get paddingTop() {return this._paddingTop;}
  set paddingTop(value) {this._paddingTop=value;}
  private _paddingBottom = 0;
  get paddingBottom() {return this._paddingBottom;}
  set paddingBottom(value) {this._paddingBottom=value;}
  private _paddingLeft = 0;
  get paddingLeft() {return this._paddingLeft;}
  set paddingLeft(value) {this._paddingLeft=value;}
  private _paddingRight = 0;
  get paddingRight() {return this._paddingRight;}
  set paddingRight(value) {this._paddingRight=value;}
  protected onEnable(): void {}
  protected onDisable(): void {}
  updateLayout(_force?: boolean): void {
    const ui=this.node.getComponent(UITransform) as UITransform;
    this.node.children.filter(child=>child.activeInHierarchy).forEach((child,index)=>{
      const cell=child.getComponent(UITransform) as UITransform;
      if(!cell)return;
      const vertical=this.startAxis===0;
      const col=vertical? index%this.constraintNum:Math.floor(index/this.constraintNum);
      const row=vertical? Math.floor(index/this.constraintNum):index%this.constraintNum;
      child.setPosition(-ui.width*ui.anchorX+this.paddingLeft+col*(cell.width*child.scale.x+this.spacingX)+cell.width*child.scale.x*cell.anchorX,
        ui.height*(1-ui.anchorY)-this.paddingTop-row*(cell.height*child.scale.y+this.spacingY)-cell.height*child.scale.y*(1-cell.anchorY),0);
    });
  }
}

export class Button extends Component {
  static Transition = { NONE: 0, SCALE: 1, COLOR: 2, SPRITE: 3 };
  static EventType = { CLICK: "click" };
  transition = Button.Transition.NONE;
  zoomScale = 1.2;
  interactable = true;
}

/** 数量滑杆的测试替身，仅保存界面写入的选取比例。 */
export class Slider extends Component {
  /** 当前进度，取值为 0 到 1。 */
  progress = 0;
}

export class BlockInputEvents extends Component {}

export class EditBox extends Component {
  /** 与Creator输入框一致的节点事件，供数量选择等实际交互专项使用。 */
  static EventType = { TEXT_CHANGED: "text-changed", EDITING_DID_ENDED: "editing-did-ended" };
  static InputFlag = { DEFAULT: 0, PASSWORD: 1 };
  static InputMode = { ANY: 0, SINGLE_LINE: 1 };
  string = "";
  placeholder = "";
  maxLength = 0;
  inputFlag = 0;
  inputMode = 0;
  textLabel: Label | null = null;
  placeholderLabel: Label | null = null;
}

export class Widget extends Component {
  static AlignMode = { ON_WINDOW_RESIZE: 1 };
  isAlignHorizontalCenter = false;
  isAlignVerticalCenter = false;
  isAlignLeft = false;
  isAlignRight = false;
  isAlignTop = false;
  isAlignBottom = false;
  horizontalCenter = 0;
  verticalCenter = 0;
  left = 0;
  right = 0;
  top = 0;
  bottom = 0;
  alignMode = 0;
  updateAlignment(): void {}
}

/** 引用计数替身只验证拥有者配对，不模拟引擎依赖释放。 */
export class Prefab {
  refCount = 0;
  isValid = true;
  addRef(): this { this.refCount++; return this; }
  decRef(): this { this.refCount = Math.max(0, this.refCount - 1); return this; }
}

export class TTFFont extends Asset {}
export class BitmapFont extends Asset {}
export class AudioClip { refCount = 0; addRef(): this { this.refCount++; return this; } decRef(): this { this.refCount--; return this; } }

export class AudioSource extends Component {
  clip: AudioClip | null = null;
  loop = false;
  volume = 1;
  play(): void {}
  stop(): void {}
}

export class UIOpacity extends Component {
  opacity = 255;
}

export class EventTouch {
  getUIDelta(): { x: number; y: number } {
    return { x: 0, y: 0 };
  }
}

export class Size {
  constructor(public width=0,public height=0) {}
}

export class Vec2 {
  static get ZERO(): Vec2 { return new Vec2(); }
  x: number;
  y: number;
  constructor(x = 0, y = 0) {
    this.x = x;
    this.y = y;
  }
}

export class Vec3 {
  x: number;
  y: number;
  z: number;
  constructor(x = 0, y = 0, z = 0) {
    this.x = x;
    this.y = y;
    this.z = z;
  }
}

export const Layers = { Enum: { UI_2D: 33554432 } };
export const HorizontalTextAlignment = { CENTER: 1, LEFT: 0, RIGHT: 2 };
export const VerticalTextAlignment = { CENTER: 1, TOP: 0, BOTTOM: 2 };
export const Overflow = { NONE: 0, CLAMP: 1, SHRINK: 2, RESIZE_HEIGHT: 3 };

const directorListeners = new Map<string, Listener[]>();

export class Director {
  static EVENT_AFTER_UPDATE = "after-update";
  static EVENT_AFTER_DRAW = "after-draw";
}

export const director = {
  once(type: string, callback: Listener): void {
    const once = (...args: unknown[]) => { director.off(type, once); callback(...args); };
    director.on(type, once);
  },
  loadScene(_name: string, _cb?: (err: Error | null, scene?: Node) => void): boolean {
    return false;
  },
  getScene(): { getChildByName(name: string): Node | null } | null {
    return null;
  },
  on(type: string, callback: Listener): void {
    const list = directorListeners.get(type) || [];
    list.push(callback);
    directorListeners.set(type, list);
  },
  off(type: string, callback: Listener): void {
    const list = directorListeners.get(type);
    if (!list) return;
    const index = list.indexOf(callback);
    if (index >= 0) list.splice(index, 1);
  },
  emit(type: string, ...args: unknown[]): void {
    const list = (directorListeners.get(type) || []).slice();
    for (let i = 0; i < list.length; i++) list[i](...args);
  },
};

export const view = {
  getVisibleSize(): { width: number; height: number } {
    return { width: 720, height: 1280 };
  },
  getDesignResolutionSize(): { width: number; height: number } {
    return { width: 720, height: 1280 };
  },
  on(_type: string, _callback: Listener): void {},
  off(_type: string, _callback: Listener): void {},
};

export const screen = {
  windowSize: { width: 720, height: 1280 },
  on(_type: string, _callback: Listener): void {},
  off(_type: string, _callback: Listener): void {},
};

export function instantiate(original: Prefab | Node | { _instantiate?: () => Node }): Node {
  const source = original as { _instantiate?: () => Node };
  if (source && typeof source._instantiate === "function") return source._instantiate();
  if (original instanceof Node) return new Node(original.name);
  return new Node("prefab");
}

export const assetManager = {
  /** 默认没有已加载Bundle，具体测试可覆盖为实际依赖夹具。 */
  getBundle(_name: string): any { return null; },
  loadBundle(name: string, cb: (err: Error | null, bundle: any) => void): void {
    // 测试适配保留完整包路径，不读取旧resources目录。
    cb(null, { load: (path: string, type: any, done: any) => resources.load(name + "/" + path, type, done) });
  },
  loadAny(_request: unknown, cb: (err: Error | null, asset: null) => void): void {
    cb(new Error("backpack-view-check 不读 uuid"), null);
  },
};

export namespace sp {
  export const spine = { wasmUtil: {} };
  export class SkeletonData {
    refCount = 0;
    isValid = true;
    uuid = "";
    addRef(): this { this.refCount++; return this; }
    decRef(): this { this.refCount--; return this; }
    destroy(): void { this.isValid = false; }
  }
  export class Skeleton extends Component {
    skeletonData: SkeletonData | null = null;
    premultipliedAlpha = false;
    setAnimation(_track: number, _name: string, _loop: boolean): void {}
    setCompleteListener(_cb: (() => void) | null): void {}
    findAnimation(name: string): { name: string } | null {
      return name ? { name } : null;
    }
  }
}

/** 应用前后台事件的测试替身，回调目标与引擎 on/off 配对语义一致。 */
export class Game {
  /** 进入后台事件名。 */
  static EVENT_HIDE = "game-hide";
  /** 返回前台事件名。 */
  static EVENT_SHOW = "game-show";
}
/** 仅供测试的前后台监听表，不影响真实 Creator 运行时。 */
const gameListeners = new Map<string, Array<{callback: Listener; target: unknown}>>();
export const game = {
  /** 登记带调用目标的事件回调。 */
  on(type: string, callback: Listener, target?: unknown): void {
    const rows = gameListeners.get(type) || [];
    rows.push({callback, target}); gameListeners.set(type, rows);
  },
  /** 只移除相同回调和目标的监听。 */
  off(type: string, callback: Listener, target?: unknown): void {
    gameListeners.set(type, (gameListeners.get(type) || []).filter(row => row.callback !== callback || row.target !== target));
  },
  /** 模拟引擎前后台事件，保持回调的 this。 */
  emit(type: string, ...args: unknown[]): void {
    for (const row of (gameListeners.get(type) || []).slice()) row.callback.apply(row.target, args);
  },
};
/** 启动测试只导入开发入口，不模拟材质或动画；误执行时明确失败，不能冒充画面验收。 */
export class EffectAsset {}
export class Material {}
export class Tween { static stopAllByTarget(): never { throw new Error("测试替身不支持动画，需要 Creator 验收"); } }
export function tween(): never { throw new Error("测试替身不支持动画，需要 Creator 验收"); }

/** 主线对话测试只需保存富文本内容，不模拟 Creator 排版。 */
export class RichText extends Component { public string = ""; }
