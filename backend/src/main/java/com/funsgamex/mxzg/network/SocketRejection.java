/** 业务异常可声明稳定协议码和重试语义，由会话层在解锁后保留原失败信封。 */
package com.funsgamex.mxzg.network;

public interface SocketRejection {
    String code();
    boolean retryable();
}
