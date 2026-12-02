/** 界面参数与展示数据，供模块逻辑和装配入口共享。 */
/** 调用方已准备的展示内容；业务配置和条件判断留在调用方。 */
export interface ConfirmArgs {
    /** 本次确认的标题；空字符串隐藏标题条，不作为配置键解释。 */
    readonly title: string;
    /** 本次确认的正文，静态文本区域按Prefab设置换行。 */
    readonly message: string;
    /** 点击确定并关闭窗口后执行一次，不由取消或空白关闭触发。 */
    readonly onConfirm: () => void;
    /** 可选确定文案，未提供时使用通用的“确定”。 */
    readonly confirmText?: string;
    /** 可选取消文案，未提供时使用通用的“取消”。 */
    readonly cancelText?: string;
    /** 默认显示取消按钮；false仅保留确定，按钮行由Prefab的Layout和Widget自动居中。 */
    readonly showCancel?: boolean;
    /** 取消按钮、空白关闭或应用清页后执行一次；未提供则只关闭。 */
    readonly onCancel?: () => void;
}

/** 调用方准备好的只读文案。 */
export interface RulesArgs {
    /** 窗口标题。 */
    readonly title: string;
    /** 左对齐展示的规则正文，换行由调用方准备。 */
    readonly message: string;
}

/** 调用方提供当前草稿、输入长度和确认后的处理方式。 */
export interface TextInputOpenArgs {
    /** 打开时原样回填的内容。 */
    readonly initialValue: string;
    /** 编辑器允许的 UTF-16 单元数；业务长度与内容规则由调用方及服务器处理。 */
    readonly maxLength: number;
    /** 只在明确确认后回传本次草稿；空字符串是否允许由调用方决定。 */
    readonly onConfirm: (value: string) => void;
}
