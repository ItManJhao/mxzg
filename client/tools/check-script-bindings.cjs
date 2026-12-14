/** 全库 Prefab/Scene 绑定检查：沿用原 Python 规则，使用项目已有 Node 运行，避免依赖 Windows Python 占位程序。 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
/** 校验并压缩脚本 UUID；5 位前缀用于类 ID，2 位前缀只用于识别旧错误格式。 */
function compress(uuid, reserved) {
  const hex = uuid.replaceAll('-', '').toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(hex)) throw new Error('无效脚本 UUID: ' + uuid);
  let out = hex.slice(0, reserved);
  for (let i = reserved; i < hex.length; i += 3) {
    const value = parseInt(hex.slice(i, i + 3), 16);
    out += alphabet[value >> 6] + alphabet[value & 63];
  }
  return out;
}
/** 递归收集文件，检查范围包括全部 assets，不限于当前业务模块。 */
function files(dir) {
  return fs.readdirSync(dir, {withFileTypes:true}).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? entry.name === '.git' ? [] : files(full) : [full];
  });
}
/** 递归检查序列化类型；CCPropertyOverrideInfo 是 Creator 3.8.8 嵌套预制体的内置覆盖记录。 */
function checkTypes(value, classes, errors, bindings, dataClasses = new Set()) {
  if (!value || typeof value !== 'object') return;
  if (Object.hasOwn(value, '__type__')) {
    const type = value.__type__;
    const builtin = Number.isInteger(type) || typeof type === 'string' && (type.startsWith('cc.') || type === 'CCPropertyOverrideInfo' || /^\d+$/.test(type));
    const inspectorData = dataClasses.has(type) && !Object.hasOwn(value, 'node') && !Object.hasOwn(value, '__prefab');
    if (!builtin && !inspectorData) {
      if (typeof type !== 'string' || type.length !== 23 || !classes.has(type)) errors.push('未解析或旧格式脚本类型: ' + String(type));
      else bindings.push(type);
    }
  }
  for (const child of Object.values(value)) checkTypes(child, classes, errors, bindings, dataClasses);
}

/** 普通 Inspector 值类使用 @ccclass 名称。组件继承类仍须使用 23 位脚本 ID。 */
function inspectorDataClasses(source) {
  return Array.from(source.matchAll(/^\s*@ccclass\(["']([\w]+)["']\)\s*(?:export\s+)?class\s+\1\s*\{/gm),
    match => match[1]);
}
/** 检查按钮引用必须指向同一序列化文件中的 Node，而不是组件或越界索引。 */
function checkButtons(data, errors) {
  if (!Array.isArray(data)) return;
  data.forEach((row, index) => {
    if (row?.__type__ !== 'cc.Button' || row._target == null) return;
    const id = row._target.__id__;
    if (!Number.isInteger(id) || data[id]?.__type__ !== 'cc.Node') errors.push('Button[' + index + '] target 不是 cc.Node');
  });
}
/** 校验预制体根节点的编辑器元数据，防止运行时可加载但 Creator 打开时报 instance 空引用。 */
function checkPrefabRoot(data, errors) {
  if (!Array.isArray(data) || data[0]?.__type__ !== 'cc.Prefab') return;
  const rootId = data[0].data?.__id__, node = data[rootId];
  const info = data[node?._prefab?.__id__];
  if (node?.__type__ !== 'cc.Node' || info?.__type__ !== 'cc.PrefabInfo'
      || info.root?.__id__ !== rootId || info.asset?.__id__ !== 0 || !info.fileId) {
    errors.push('Prefab 根节点缺少有效 PrefabInfo（Creator 无法打开）');
  }
}
/** 对齐 Creator generateTargetMap。只有母版节点树上的节点和组件能作为直接嵌套目标。 */
function prefabTargets(data) {
  const targets = new Map();
  function visit(node) {
    const info = data[node?._prefab?.__id__];
    if (!info || info.instance) return;
    targets.set(info.fileId, node);
    for (const ref of node._components || []) {
      const component = data[ref.__id__];
      const id = data[component?.__prefab?.__id__]?.fileId;
      if (id) targets.set(id, component);
    }
    for (const child of node._children || []) visit(data[child.__id__]);
  }
  visit(data[data[0].data?.__id__]);
  return targets;
}

/** 识别项目常用的 @property(Button) 与 @property([Node])，核对跨预制体回填的类型。 */
function inspectorBindings(source) {
  const fields = new Map();
  for (const m of source.matchAll(/@property\(\s*(\[?)(\w+)\]?\s*\)\s+(?:(?:public|private|protected|readonly)\s+)*(\w+)/g)) {
    fields.set(m[3], {type: m[2], array: !!m[1]});
  }
  return fields;
}

/** 检查直接嵌套的属性覆盖、子节点和组件挂载，以及外层脚本到母版组件的回填。 */
function checkNestedPrefabs(data, prefabs, errors, scripts) {
  const instances = new Map();
  function resolve(targets, ref) {
    const info = data[ref?.__id__];
    if (info?.__type__ === 'cc.TargetInfo' && info.localID?.length === 1) return targets?.get(info.localID[0]);
  }
  for (const node of data.filter(row => row?.__type__ === 'cc.Node')) {
    const info = data[node._prefab?.__id__];
    if (!info?.instance) continue;
    const nested = prefabs.get(info.asset?.__uuid__), instance = data[info.instance.__id__];
    if (!nested || instance?.__type__ !== 'cc.PrefabInstance') {
      errors.push('嵌套预制体资源或实例缺失: ' + info.asset?.__uuid__);
      continue;
    }
    const targets = prefabTargets(nested);
    instances.set(node, targets);
    const owner = data[data[instance.prefabRootNode?.__id__]?._prefab?.__id__];
    if (!owner?.nestedPrefabInstanceRoots?.some(ref => data[ref.__id__] === node)
        || targets.get(info.fileId) !== nested[nested[0].data.__id__]) {
      errors.push('嵌套根未登记或与母版不符: ' + nested[0]._name);
    }
    for (const ref of instance.propertyOverrides || []) {
      const override = data[ref.__id__];
      if (override?.__type__ !== 'CCPropertyOverrideInfo' || !resolve(targets, override.targetInfo)) {
        errors.push('嵌套属性覆盖目标无效: ' + nested[0]._name);
      }
    }
    for (const ref of instance.mountedChildren || []) {
      const mount = data[ref.__id__];
      if (mount?.__type__ !== 'cc.MountedChildrenInfo' || resolve(targets, mount.targetInfo)?.__type__ !== 'cc.Node'
          || !mount.nodes?.length || mount.nodes.some(item => data[item?.__id__]?.__type__ !== 'cc.Node')) {
        errors.push('嵌套挂载子节点无效: ' + nested[0]._name);
      }
    }
    for (const ref of instance.mountedComponents || []) {
      const mount = data[ref.__id__];
      if (mount?.__type__ !== 'cc.MountedComponentsInfo' || resolve(targets, mount.targetInfo)?.__type__ !== 'cc.Node'
          || !mount.components?.length || mount.components.some(item => !data[item?.__id__]?.__prefab)) {
        errors.push('嵌套挂载组件无效: ' + nested[0]._name);
      }
    }
  }
  // Creator 只在宿主根和已登记的实例根执行 applyTargetOverrides，孤立记录不会生效。
  const pending = new Set(data.filter(row => row?.__type__ === 'cc.TargetOverrideInfo'));
  const root = data[data[0]?.data?.__id__ ?? data[0]?.scene?.__id__];
  for (const node of [root, ...instances.keys()]) {
    const owner = data[node?._prefab?.__id__];
    for (const ref of owner?.targetOverrides || []) {
      const binding = data[ref.__id__];
      const source = data[binding?.source?.__id__];
      const fieldOwner = binding?.sourceInfo ? resolve(instances.get(source), binding.sourceInfo) : source;
      const target = resolve(instances.get(data[binding?.target?.__id__]), binding?.targetInfo);
      const path = binding?.propertyPath || [];
      const script = scripts.get(fieldOwner?.__type__);
      const expected = script?.fields.get(path[0]);
      const actual = scripts.get(target?.__type__)?.name || target?.__type__?.replace(/^cc\./, '');
      const slot = path.slice(0, -1).reduce((value, key) => value?.[key], fieldOwner);
      if (!pending.delete(binding) || !target || !slot || !Object.hasOwn(slot, path.at(-1))
          || script && (!expected || expected.type !== actual || expected.array !== (path.length > 1))) {
        errors.push('嵌套脚本绑定无效: ' + path.join('.') + ' -> ' + (actual || '缺失目标'));
      }
    }
  }
  for (const binding of pending) errors.push('嵌套绑定未登记: ' + binding.propertyPath?.join('.'));
}
/** 同一母版挂载业务节点和脚本，向脚本数组回填母版按钮。 */
function testNestedBindings() {
  const ref = __id__ => ({__id__});
  const panel = [
    {data: ref(1)}, {__type__: 'cc.Node', _prefab: ref(2), _components: [ref(3)]}, {fileId: 'root'},
    {__type__: 'cc.Button', __prefab: ref(4)}, {fileId: 'close'},
  ];
  const host = [
    {data: ref(1)}, {__type__: 'cc.Node', _prefab: ref(2)},
    {nestedPrefabInstanceRoots: [ref(3)], targetOverrides: [ref(6)]},
    {__type__: 'cc.Node', _prefab: ref(4)}, {fileId: 'root', instance: ref(5), asset: {__uuid__: 'panel'}},
    {__type__: 'cc.PrefabInstance', prefabRootNode: ref(1), mountedChildren: [ref(9)], mountedComponents: [ref(10)]},
    {__type__: 'cc.TargetOverrideInfo', source: ref(7), propertyPath: ['buttons', '0'], target: ref(3), targetInfo: ref(8)},
    {__type__: 'view', buttons: [null], __prefab: ref(12)}, {__type__: 'cc.TargetInfo', localID: ['close']},
    {__type__: 'cc.MountedChildrenInfo', targetInfo: ref(11), nodes: [ref(13)]},
    {__type__: 'cc.MountedComponentsInfo', targetInfo: ref(11), components: [ref(7)]},
    {__type__: 'cc.TargetInfo', localID: ['root']}, {fileId: 'view'}, {__type__: 'cc.Node'},
  ];
  const scripts = new Map([['view', {fields: inspectorBindings('@property([Button]) private buttons: Button[] = [];')}]]);
  function check() {
    const errors = [];
    checkNestedPrefabs(host, new Map([['panel', panel]]), errors, scripts);
    return errors.length;
  }
  assert.equal(check(), 0);
  host[8].localID = ['missing'];
  assert.equal(check(), 1);
  host[8].localID = ['root'];
  assert.equal(check(), 1);
  host[8].localID = ['close'];
  host[6].propertyPath[1] = '1';
  assert.equal(check(), 1);
  host[6].propertyPath[1] = '0';
  host[11].localID = ['close'];
  assert.equal(check(), 2);
  host[11].localID = ['root'];
  host[2].targetOverrides = [];
  assert.equal(check(), 1);
}
/** 固定压缩锚点及反例，防止检查器放过 22 位 ID、未知类或错误按钮引用。 */
function selfTest() {
  testNestedBindings();
  for (const [uuid, packed, legacy] of [
    ['7a774133-36cb-47c5-9fca-3c6664370c6c','7a774EzNstHxZ/KPGZkNwxs','7ad0EzNstHxZ/KPGZkNwxs'],
    ['c4e8a1d2-7b63-4e90-8f15-6a2d9c0b47e3','c4e8aHSe2NOkI8Vai2cC0fj','c46KHSe2NOkI8Vai2cC0fj'],
    ['266a134c-7061-4e2c-852d-74d2385fe11a','266a1NMcGFOLIUtdNI4X+Ea','26ahNMcGFOLIUtdNI4X+Ea'],
  ]) {
    assert.equal(compress(uuid,5),packed); assert.equal(compress(uuid,2),legacy);
    const errors=[], bindings=[];
    checkTypes([{__type__:packed},{nested:{__type__:legacy}},{__type__:'unknown'},{__type__:true},{__type__:'cc.Node'},{__type__:123}],new Set([packed]),errors,bindings);
    assert.equal(bindings.length,1); assert.equal(errors.length,3);
  }
  const errors=[];
  checkButtons([{__type__:'cc.Node'},{__type__:'cc.Button',_target:{__id__:0}},{__type__:'cc.Button',_target:{__id__:1}},{__type__:'cc.Button',_target:{__id__:99}}],errors);
  assert.equal(errors.length,2);
  const missing=[{__type__:'cc.Prefab',data:{__id__:1}},{__type__:'cc.Node',_prefab:null}];
  const prefabErrors=[]; checkPrefabRoot(missing,prefabErrors); assert.equal(prefabErrors.length,1);
  missing[1]._prefab={__id__:2}; missing.push({__type__:'cc.PrefabInfo',root:{__id__:1},asset:{__id__:0},fileId:'root'});
  const validErrors=[]; checkPrefabRoot(missing,validErrors); assert.equal(validErrors.length,0);
  const values = new Set(inspectorDataClasses('@ccclass("EnumItem")\nexport class EnumItem {}\n'
    + '@ccclass("Wrong")\nclass Wrong extends Component {}'));
  assert.deepEqual([...values], ['EnumItem']);
  const valueErrors = [];
  checkTypes([{__type__:'EnumItem',state:'available'},{__type__:'EnumItem',node:{__id__:1}},
    {__type__:'MisspelledItem'}], new Set(), valueErrors, [], values);
  assert.equal(valueErrors.length,2);
  assert.throws(()=>compress('broken',5));
}
/** 全库扫描脚本元数据与所有预制体/场景；任何失败均返回非零退出码。 */
function main() {
  selfTest();
  const all = files(path.join(root,'client/assets')), classes = new Map(), dataClasses = new Set();
  for (const file of all.filter(p=>/\.(ts|js)\.meta$/.test(p))) {
    const meta = JSON.parse(fs.readFileSync(file,'utf8'));
    if (!['typescript','javascript'].includes(meta.importer)) continue;
    if (!fs.existsSync(file.slice(0,-5))) throw new Error('脚本源文件缺失: ' + file);
    const id = compress(meta.uuid || '',5);
    if (classes.has(id)) throw new Error('脚本 UUID 重复: ' + file + ' / ' + classes.get(id).file);
    const source = fs.readFileSync(file.slice(0,-5),'utf8');
    const name = path.parse(file.slice(0, -5)).name;
    const base = source.match(/@ccclass\(["']\w+["']\)\s*(?:export\s+)?(?:abstract\s+)?class\s+\w+\s+extends\s+(\w+)/)?.[1];
    classes.set(id, {file: path.relative(root,file), name, base, fields: inspectorBindings(source)});
    for (const name of inspectorDataClasses(source)) dataClasses.add(name);
  }
  // 子弹窗可在父类声明 Inspector 字段，例如冒险日记的两份奖励窗共用关闭钮。
  const byName = new Map(Array.from(classes.values(), script => [script.name, script]));
  for (const script of classes.values()) {
    const parent = byName.get(script.base);
    if (parent) script.fields = new Map([...parent.fields, ...script.fields]);
  }
  const errors=[], bindings=[];
  const assets = all.filter(p=>/\.(prefab|scene)$/.test(p));
  const prefabs=new Map(assets.filter(file=>file.endsWith('.prefab')).map(file=>[JSON.parse(fs.readFileSync(file+'.meta','utf8')).uuid,JSON.parse(fs.readFileSync(file,'utf8'))]));
  for (const file of assets) {
    const data=JSON.parse(fs.readFileSync(file,'utf8')), local=[];
    checkTypes(data,classes,local,bindings,dataClasses); checkButtons(data,local); checkPrefabRoot(data,local); checkNestedPrefabs(data,prefabs,local,classes);
    errors.push(...local.map(message=>path.relative(root,file)+': '+message));
  }
  if (errors.length) throw new Error(errors.join('\n'));
  console.log(`PASS 全库绑定：${classes.size} 个脚本，${assets.length} 个 Prefab/Scene，${bindings.length} 处脚本绑定；无旧格式/未知类/无效按钮目标。检查器反例通过。`);
}
try { main(); } catch (error) { console.error(error.message); process.exitCode=1; }
