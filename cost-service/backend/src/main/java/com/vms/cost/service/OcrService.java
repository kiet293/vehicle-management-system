package com.vms.cost.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.vms.cost.dto.OcrReceiptResponse;
import com.vms.cost.entity.CostType;
import com.vms.cost.exception.BadRequestException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.http.*;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.math.BigDecimal;
import java.net.MalformedURLException;
import java.nio.file.*;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.*;

@Service
@RequiredArgsConstructor
@Slf4j
public class OcrService {

    private final ObjectMapper objectMapper;

    @Value("${app.upload.dir:/app/uploads/receipts}")
    private String uploadDir;

    @Value("${app.gemini.api-key:${GEMINI_API_KEY:}}")
    private String geminiApiKey;

    @Value("${app.gemini.model:gemini-3.5-flash}")
    private String geminiModel;

    private static final List<String> FALLBACK_MODELS = List.of(
            "gemini-3.5-flash",
            "gemini-3.8-flash",
            "gemini-3.5-flash-lite",
            "gemini-flash-latest"
    );

    /**
     * Quét và trích xuất thông tin hóa đơn từ file ảnh tải lên
     */
    public OcrReceiptResponse scanReceipt(MultipartFile file, String baseUrl) {
        if (file == null || file.isEmpty()) {
            throw new BadRequestException("Vui lòng tải lên file ảnh hóa đơn hợp lệ");
        }

        String contentType = file.getContentType();
        if (contentType == null || (!contentType.startsWith("image/") && !contentType.equals("application/pdf"))) {
            throw new BadRequestException("Chỉ chấp nhận file định dạng hình ảnh (JPG, PNG, WEBP) hoặc PDF");
        }

        String activeApiKey = resolveApiKey();

        if (activeApiKey == null || activeApiKey.isBlank()) {
            throw new BadRequestException("OCR chưa được cấu hình API key. Vui lòng liên hệ quản trị viên.");
        }

        OcrReceiptResponse response;
        try {
            response = extractWithGeminiVision(file, activeApiKey);
            response.setAiExtracted(true);
            response.setMessage("Trích xuất thông tin hóa đơn thành công bằng Gemini Vision AI");
        } catch (Exception e) {
            log.warn("Gemini OCR failed: {}", e.getClass().getSimpleName());
            throw new BadRequestException("Không thể nhận diện hóa đơn bằng Gemini. Vui lòng thử lại hoặc liên hệ quản trị viên.");
        }

        String savedFileName = saveReceiptFile(file);
        response.setReceiptImageUrl((baseUrl != null ? baseUrl : "") + "/api/costs/receipts/" + savedFileName);
        return response;
    }

    private String resolveApiKey() {
        if (geminiApiKey != null && !geminiApiKey.trim().isEmpty() && !geminiApiKey.contains("placeholder")) {
            return geminiApiKey.trim();
        }
        String envKey = System.getenv("GEMINI_API_KEY");
        if (envKey != null && !envKey.trim().isEmpty() && !envKey.contains("placeholder")) {
            return envKey.trim();
        }
        return null;
    }

    /**
     * Gọi Google Gemini Vision API để bóc tách hóa đơn
     */
    private OcrReceiptResponse extractWithGeminiVision(MultipartFile file, String apiKey) throws IOException {
        String base64Data = Base64.getEncoder().encodeToString(file.getBytes());
        String mimeType = file.getContentType() != null ? file.getContentType() : "image/jpeg";

        String prompt = """
                Bạn là hệ thống AI chuyên gia bóc tách hóa đơn chi phí cho xe & phương tiện giao thông tại Việt Nam (xăng dầu Petrolimex/PVOIL, vé BOT cầu đường, phiếu bảo dưỡng sửa chữa garage, bảo hiểm, gửi xe, rửa xe...).
                Hãy đọc kỹ hình ảnh hóa đơn và trích xuất ra duy nhất một đối tượng JSON hợp lệ (không kèm markdown ```json, không giải thích gì thêm) theo schema sau:
                {
                  "amount": <Số tiền tổng thanh toán bằng số nguyên hoặc số thực, ví dụ: 850000>,
                  "costType": "<Một trong các giá trị: FUEL, TOLL, MAINTENANCE, INSURANCE, OTHER>",
                  "costDate": "<Ngày hóa đơn định dạng YYYY-MM-DD nếu thấy, nếu không thấy thì null>",
                  "vehiclePlate": "<Biển số xe nếu có ghi trên hóa đơn dạng 30A-888.88 hoặc 51K-999.99, hoặc null>",
                  "merchantName": "<Tên đơn vị phát hành hóa đơn / cây xăng / trạm thu phí / garage>",
                  "invoiceNumber": "<Số hóa đơn / Số vé / Mã tra cứu nếu có>",
                  "description": "<Tóm tắt ngắn gọn nội dung chi phí bằng tiếng Việt>"
                }
                Quy tắc phân loại costType:
                - Chữ xăng, dầu, DO, RON 95, E5, Petrolimex, PV OIL, lít, đ/lít -> FUEL
                - Chữ BOT, vé cầu đường, thu phí tự động, VETC, ePass -> TOLL
                - Chữ bảo dưỡng, thay dầu, nhớt, sửa chữa, phụ tùng, lốp xe, garage -> MAINTENANCE
                - Chữ bảo hiểm, PTI, Bảo Việt, PVI, TNDS -> INSURANCE
                - Khác -> OTHER
                """;

        Map<String, Object> inlineData = Map.of(
                "mime_type", mimeType,
                "data", base64Data);
        Map<String, Object> part1 = Map.of("text", prompt);
        Map<String, Object> part2 = Map.of("inline_data", inlineData);

        Map<String, Object> contentObj = Map.of(
                "parts", List.of(part1, part2));

        Map<String, Object> generationConfig = Map.of(
                "response_mime_type", "application/json",
                "temperature", 0.1);

        Map<String, Object> requestBody = Map.of(
                "contents", List.of(contentObj),
                "generationConfig", generationConfig);

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.set("x-goog-api-key", apiKey);
        HttpEntity<Map<String, Object>> entity = new HttpEntity<>(requestBody, headers);

        // Danh sách model ưu tiên thử
        List<String> modelsToTry = new ArrayList<>();
        if (geminiModel != null && !geminiModel.trim().isEmpty() && !geminiModel.equals("gemini-1.5-flash")) {
            modelsToTry.add(geminiModel.trim());
        }
        for (String m : FALLBACK_MODELS) {
            if (!modelsToTry.contains(m)) {
                modelsToTry.add(m);
            }
        }

        // Gemini is an external API and must not receive the user's internal bearer token.
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(5000);
        requestFactory.setReadTimeout(30000);
        RestTemplate geminiClient = new RestTemplate(requestFactory);

        String jsonResponse = null;
        Exception lastException = null;

        for (String modelName : modelsToTry) {
            String apiUrl = "https://generativelanguage.googleapis.com/v1beta/models/" + modelName
                    + ":generateContent";
            try {
                log.info("Attempting Gemini OCR with model: {}", modelName);
                jsonResponse = geminiClient.postForObject(apiUrl, entity, String.class);
                if (jsonResponse != null && !jsonResponse.isEmpty()) {
                    log.info("Gemini OCR succeeded with model: {}", modelName);
                    break;
                }
            } catch (Exception ex) {
                log.warn("Gemini model {} failed: {}", modelName, ex.getMessage());
                lastException = ex;
            }
        }

        if (jsonResponse == null || jsonResponse.isEmpty()) {
            throw new RuntimeException("Phản hồi rỗng từ Gemini API hoặc tất cả các model đều thất bại", lastException);
        }

        JsonNode rootNode = objectMapper.readTree(jsonResponse);
        JsonNode candidates = rootNode.path("candidates");
        if (candidates.isMissingNode() || !candidates.isArray() || candidates.isEmpty()) {
            throw new RuntimeException("Không tìm thấy kết quả từ Gemini API: " + jsonResponse);
        }

        JsonNode partsNode = candidates.get(0).path("content").path("parts");
        String generatedText = "";
        if (partsNode.isArray()) {
            for (JsonNode p : partsNode) {
                if (p.hasNonNull("text")) {
                    String t = p.get("text").asText().trim();
                    if (t.startsWith("{") || t.startsWith("```")) {
                        generatedText = t;
                        break;
                    }
                    if (generatedText.isEmpty()) {
                        generatedText = t;
                    }
                }
            }
        }

        log.debug("Gemini raw generated text: {}", generatedText);

        // Parse JSON output của Gemini
        // Loại bỏ markdown code fence nếu có
        String cleanJson = generatedText.replaceAll("^```json\\s*", "").replaceAll("```$", "").trim();
        JsonNode extracted = objectMapper.readTree(cleanJson);

        BigDecimal amount = null;
        if (extracted.hasNonNull("amount")) {
            try {
                amount = new BigDecimal(extracted.get("amount").asText().replaceAll("[^0-9.]", ""));
            } catch (Exception ignored) {
            }
        }

        CostType costType = CostType.FUEL;
        if (extracted.hasNonNull("costType")) {
            try {
                costType = CostType.valueOf(extracted.get("costType").asText().toUpperCase().trim());
            } catch (Exception ignored) {
            }
        }

        LocalDate costDate = null;
        if (extracted.hasNonNull("costDate")) {
            try {
                costDate = LocalDate.parse(extracted.get("costDate").asText().trim(), DateTimeFormatter.ISO_LOCAL_DATE);
                if (costDate.isAfter(LocalDate.now().plusDays(2))) {
                    costDate = LocalDate.now();
                }
            } catch (Exception ignored) {
            }
        }
        if (costDate == null) {
            costDate = LocalDate.now();
        }

        String vehiclePlate = extracted.hasNonNull("vehiclePlate") ? extracted.get("vehiclePlate").asText().trim()
                : null;
        String merchantName = extracted.hasNonNull("merchantName") ? extracted.get("merchantName").asText().trim()
                : null;
        String invoiceNumber = extracted.hasNonNull("invoiceNumber") ? extracted.get("invoiceNumber").asText().trim()
                : null;
        String description = extracted.hasNonNull("description") ? extracted.get("description").asText().trim() : null;

        return OcrReceiptResponse.builder()
                .amount(amount != null ? amount : BigDecimal.ZERO)
                .costType(costType)
                .costDate(costDate)
                .vehiclePlate(vehiclePlate)
                .merchantName(merchantName)
                .invoiceNumber(invoiceNumber)
                .description(description)
                .rawText(cleanJson)
                .build();
    }

    /**
     * Lưu file hình ảnh vào thư mục upload
     */
    private String saveReceiptFile(MultipartFile file) {
        try {
            Path targetDir = Paths.get(uploadDir).toAbsolutePath().normalize();
            if (!Files.exists(targetDir)) {
                Files.createDirectories(targetDir);
            }

            String originalName = file.getOriginalFilename();
            String extension = ".jpg";
            if (originalName != null && originalName.lastIndexOf('.') != -1) {
                extension = originalName.substring(originalName.lastIndexOf('.')).toLowerCase();
            }
            if (!java.util.Set.of(".jpg", ".jpeg", ".png", ".webp", ".gif", ".pdf").contains(extension)) {
                throw new BadRequestException("Định dạng file không được hỗ trợ: " + extension);
            }

            String cleanFileName = "receipt_" + System.currentTimeMillis() + "_"
                    + UUID.randomUUID().toString().substring(0, 8) + extension;
            Path destination = targetDir.resolve(cleanFileName).normalize();
            if (!destination.startsWith(targetDir)) {
                throw new BadRequestException("Đường dẫn lưu file không hợp lệ");
            }

            Files.copy(file.getInputStream(), destination, StandardCopyOption.REPLACE_EXISTING);
            log.info("Saved receipt file to: {}", destination);
            return cleanFileName;
        } catch (IOException e) {
            log.error("Failed to save receipt file: {}", e.getMessage(), e);
            throw new RuntimeException("Không thể lưu file hóa đơn: " + e.getMessage());
        }
    }

    /**
     * Tải file hóa đơn theo tên file
     */
    public Resource loadReceiptAsResource(String filename) {
        try {
            if (filename == null || filename.trim().isEmpty()) {
                throw new BadRequestException("Tên file không hợp lệ");
            }
            Path baseDir = Paths.get(uploadDir).toAbsolutePath().normalize();
            Path filePath = baseDir.resolve(filename).normalize();
            if (!filePath.startsWith(baseDir) || filePath.equals(baseDir)) {
                throw new BadRequestException("Đường dẫn file không hợp lệ: " + filename);
            }
            Resource resource = new UrlResource(filePath.toUri());
            if (resource.exists() && resource.isReadable()) {
                return resource;
            } else {
                throw new BadRequestException("Không tìm thấy file ảnh hóa đơn: " + filename);
            }
        } catch (MalformedURLException e) {
            throw new BadRequestException("Đường dẫn file không hợp lệ: " + filename);
        }
    }
}
