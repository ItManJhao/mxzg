/** 验证长连接异常兜底保留脱敏的定位信息，并交付可恢复的错误响应。 */
package com.funsgamex.mxzg.network;

import com.funsgamex.mxzg.auth.SessionService;
import java.net.URI;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.web.socket.BinaryMessage;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.WebSocketSession;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(OutputCaptureExtension.class)
class GameSocketHandlerLoggingTest {
    @Test
    void logsRootStackWithoutSensitiveDataAndClosesConnection(CapturedOutput output) throws Exception {
        String token = "t".repeat(43);
        String requestId = "e268b98e-810a-4ba2-af43-a3473fc51f72";
        String connectionId = "test-sensitive-connection";
        var root = new UnsupportedOperationException("sensitive-root-message " + token);
        root.setStackTrace(new StackTraceElement[] {
            new StackTraceElement("test.RootFailure", "lookup", "RootFailure.java", 17)
        });
        var failure = new IllegalStateException("sensitive-wrapper-message", root);
        failure.setStackTrace(new StackTraceElement[] {
            new StackTraceElement("test.WrapperFailure", "wrap", "WrapperFailure.java", 23)
        });
        var sessions = mock(SessionService.class);
        when(sessions.requireRole("Bearer " + token)).thenThrow(failure);
        var handler = new GameSocketHandler(sessions, null, null, null, null, List.of());
        var socket = mock(WebSocketSession.class);
        when(socket.getAcceptedProtocol()).thenReturn(GameProtocolCodec.SUBPROTOCOL);
        when(socket.getUri()).thenReturn(URI.create("ws://localhost/game"));
        when(socket.getId()).thenReturn(connectionId);
        handler.afterConnectionEstablished(socket);

        var frame = new BinaryMessage(GameProtocolCodec.encode(Map.of(
            "version", 1, "kind", "request", "name", "session.authenticate", "id", requestId,
            "body", Map.of("accessToken", token, "clientInstanceId", "cc1b8edd-c4e4-4b7e-a073-6afb3037c617"))));
        handler.handleMessage(socket, frame);

        assertThat(output.getAll()).contains("name=session.authenticate", "java.lang.UnsupportedOperationException",
            "test.RootFailure.lookup(RootFailure.java:17)").doesNotContain("WrapperFailure.java",
                "sensitive-wrapper-message", "sensitive-root-message", token, requestId, connectionId);
        var reply = ArgumentCaptor.forClass(BinaryMessage.class);
        verify(socket).sendMessage(reply.capture());
        assertThat(GameProtocolCodec.decode(reply.getValue().getPayload().array()).path("error").path("code").asString())
            .isEqualTo("INTERNAL_ERROR");
        verify(socket).close(CloseStatus.SERVER_ERROR);
    }
}
