/** 请求适配器在当前角色锁内返回明确失败，保留服务原提示和重试标记。 */
package com.funsgamex.mxzg.network;

public final class SocketRejectedException extends RuntimeException implements SocketRejection {
    private final String code;
    private final boolean retryable;

    /** 保存失败信封使用的协议码、提示文本和重试标记。 */
    public SocketRejectedException(String code, String message, boolean retryable) {
        super(message);
        this.code = code;
        this.retryable = retryable;
    }

    @Override
    public String code() {
        return code;
    }

    @Override
    public boolean retryable() {
        return retryable;
    }
}
