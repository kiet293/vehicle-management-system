package com.vms.user.service;

import com.vms.user.config.JwtTokenProvider;
import com.vms.user.dto.*;
import com.vms.user.entity.Role;
import com.vms.user.entity.User;
import com.vms.user.entity.UserStatus;
import com.vms.user.exception.BadRequestException;
import com.vms.user.exception.ResourceNotFoundException;
import com.vms.user.exception.UnauthorizedException;
import com.vms.user.repository.UserRepository;
import jakarta.persistence.criteria.Predicate;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class UserService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtTokenProvider jwtTokenProvider;

    private static final Pattern EMAIL_PATTERN = Pattern.compile("^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,6}$");
    private static final Pattern PHONE_PATTERN = Pattern.compile("^0\\d{9}$");

    public LoginResponse login(LoginRequest request) {
        if (request.getUsername() == null || request.getUsername().trim().isEmpty()) {
            throw new BadRequestException("Vui lòng nhập tên đăng nhập");
        }
        if (request.getPassword() == null || request.getPassword().trim().isEmpty()) {
            throw new BadRequestException("Vui lòng nhập mật khẩu");
        }

        User user = userRepository.findByUsername(request.getUsername().trim())
                .orElseThrow(() -> new UnauthorizedException("Tên đăng nhập hoặc mật khẩu không chính xác. Vui lòng thử lại."));

        if (user.getStatus() == UserStatus.LOCKED) {
            throw new UnauthorizedException("Tài khoản của bạn đã bị khóa. Vui lòng liên hệ Quản trị viên để được hỗ trợ.");
        }

        if (!passwordEncoder.matches(request.getPassword(), user.getPassword())) {
            throw new UnauthorizedException("Tên đăng nhập hoặc mật khẩu không chính xác. Vui lòng thử lại.");
        }

        String token = jwtTokenProvider.generateToken(user);
        return new LoginResponse(token, UserDTO.fromEntity(user));
    }

    @Transactional
    public LoginResponse register(RegisterRequest request) {
        if (request.getPassword() == null || request.getPassword().trim().length() < 6) {
            throw new BadRequestException("Mật khẩu phải có tối thiểu 6 ký tự");
        }
        // Allow self-registration as DRIVER or MANAGER; block ADMIN to prevent privilege escalation
        Role requestedRole = request.getRole() != null ? request.getRole() : Role.DRIVER;
        if (requestedRole == Role.ADMIN) {
            throw new BadRequestException("Không thể tự đăng ký tài khoản Quản trị viên (ADMIN)");
        }
        CreateUserRequest createReq = CreateUserRequest.builder()
                .username(request.getUsername())
                .password(request.getPassword())
                .fullName(request.getFullName())
                .email(request.getEmail())
                .phone(request.getPhone())
                .role(requestedRole)
                .driverLicenseNumber(requestedRole == Role.DRIVER ? request.getDriverLicenseNumber() : null)
                .driverLicenseClass(requestedRole == Role.DRIVER ? request.getDriverLicenseClass() : null)
                .build();
        UserDTO userDTO = createUserInternal(createReq);
        User user = userRepository.findById(userDTO.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy người dùng vừa tạo"));
        String token = jwtTokenProvider.generateToken(user);
        return new LoginResponse(token, userDTO);
    }

    public UserDTO getCurrentUser(String tokenHeader) {
        if (tokenHeader == null || !tokenHeader.startsWith("Bearer ")) {
            throw new UnauthorizedException("Phiên làm việc không hợp lệ hoặc đã hết hạn.");
        }
        String token = tokenHeader.substring(7);
        if (!jwtTokenProvider.validateToken(token)) {
            throw new UnauthorizedException("Phiên làm việc đã hết hạn. Vui lòng đăng nhập lại.");
        }
        String username = jwtTokenProvider.getUsernameFromToken(token);
        User user = userRepository.findByUsername(username)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy thông tin người dùng."));
        return UserDTO.fromEntity(user);
    }

    private Specification<User> buildUserFilterSpec(Role role, String search) {
        return (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            if (role != null) {
                predicates.add(cb.equal(root.get("role"), role));
            }
            if (search != null && !search.trim().isEmpty()) {
                String pattern = "%" + search.trim().toLowerCase() + "%";
                predicates.add(cb.or(
                        cb.like(cb.lower(cb.coalesce(root.get("fullName"), "")), pattern),
                        cb.like(cb.lower(cb.coalesce(root.get("username"), "")), pattern),
                        cb.like(cb.lower(cb.coalesce(root.get("email"), "")), pattern),
                        cb.like(cb.lower(cb.coalesce(root.get("phone"), "")), pattern)
                ));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };
    }

    public List<UserDTO> getAllUsers(Role role, String search, String tokenHeader) {
        User caller = requireAuthenticatedCaller(tokenHeader);
        if (caller.getRole() == Role.DRIVER && role != Role.DRIVER) {
            throw new UnauthorizedException("Bạn không có quyền xem danh sách toàn bộ nhân viên.");
        }
        return userRepository.findAll(buildUserFilterSpec(role, search), Sort.by(Sort.Direction.DESC, "id"))
                .stream()
                .map(UserDTO::fromEntity)
                .collect(Collectors.toList());
    }

    public Page<UserDTO> getUsersPaged(Role role, String search, int page, int size, String tokenHeader) {
        User caller = requireAuthenticatedCaller(tokenHeader);
        if (caller.getRole() == Role.DRIVER && role != Role.DRIVER) {
            throw new UnauthorizedException("Bạn không có quyền xem danh sách toàn bộ nhân viên.");
        }
        int safePage = Math.max(0, page);
        int safeSize = Math.min(100, Math.max(1, size));
        return userRepository.findAll(
                        buildUserFilterSpec(role, search),
                        PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, "id")))
                .map(UserDTO::fromEntity);
    }

    public UserDTO getUserById(Long id, String tokenHeader) {
        User caller = requireAuthenticatedCaller(tokenHeader);
        if (caller.getRole() == Role.DRIVER && !caller.getId().equals(id)) {
            throw new UnauthorizedException("Bạn không có quyền xem thông tin của nhân viên khác.");
        }
        User user = userRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy nhân viên với ID: " + id));
        return UserDTO.fromEntity(user);
    }

    private UserDTO createUserInternal(CreateUserRequest request) {
        if (request.getUsername() == null || request.getUsername().trim().isEmpty()) {
            throw new BadRequestException("Tên đăng nhập không được để trống");
        }
        if (userRepository.existsByUsername(request.getUsername().trim())) {
            throw new BadRequestException("Tên đăng nhập này đã được sử dụng");
        }
        if (request.getFullName() == null || request.getFullName().trim().length() < 2 || request.getFullName().trim().length() > 100) {
            throw new BadRequestException("Họ tên không được để trống (từ 2 đến 100 ký tự)");
        }
        if (request.getEmail() == null || !EMAIL_PATTERN.matcher(request.getEmail().trim()).matches()) {
            throw new BadRequestException("Địa chỉ email không hợp lệ (ví dụ: nguyenvana@gmail.com)");
        }
        if (userRepository.existsByEmail(request.getEmail().trim())) {
            throw new BadRequestException("Email này đã được sử dụng bởi một nhân viên khác");
        }
        if (request.getPhone() != null && !request.getPhone().trim().isEmpty() && !PHONE_PATTERN.matcher(request.getPhone().trim()).matches()) {
            throw new BadRequestException("Số điện thoại không hợp lệ (phải gồm 10 chữ số bắt đầu bằng số 0)");
        }
        if (request.getRole() == Role.DRIVER) {
            if (request.getDriverLicenseClass() == null || request.getDriverLicenseClass().trim().isEmpty()) {
                throw new BadRequestException("Vui lòng chọn hạng bằng lái cho tài xế (B1, B2, C, D, E, FC)");
            }
        }

        String rawPassword = (request.getPassword() != null && !request.getPassword().trim().isEmpty()) 
                ? request.getPassword().trim() 
                : "123456";

        User user = User.builder()
                .username(request.getUsername().trim())
                .password(passwordEncoder.encode(rawPassword))
                .fullName(request.getFullName().trim())
                .email(request.getEmail().trim())
                .phone(request.getPhone() != null ? request.getPhone().trim() : "")
                .role(request.getRole() != null ? request.getRole() : Role.DRIVER)
                .driverLicenseNumber(request.getRole() == Role.DRIVER ? request.getDriverLicenseNumber() : null)
                .driverLicenseClass(request.getRole() == Role.DRIVER ? request.getDriverLicenseClass() : null)
                .status(UserStatus.ACTIVE)
                .build();

        User saved = userRepository.save(user);
        return UserDTO.fromEntity(saved);
    }

    private User requireAuthenticatedCaller(String tokenHeader) {
        if (tokenHeader == null || !tokenHeader.startsWith("Bearer ")) {
            throw new UnauthorizedException("Yêu cầu xác thực. Vui lòng đăng nhập lại.");
        }
        String token = tokenHeader.substring(7);
        if (!jwtTokenProvider.validateToken(token)) {
            throw new UnauthorizedException("Phiên làm việc không hợp lệ hoặc đã hết hạn.");
        }
        String username = jwtTokenProvider.getUsernameFromToken(token);
        User caller = userRepository.findByUsername(username)
                .orElseThrow(() -> new UnauthorizedException("Không tìm thấy thông tin người dùng xác thực."));
        if (caller.getStatus() == UserStatus.LOCKED) {
            throw new UnauthorizedException("Tài khoản của bạn đã bị khóa.");
        }
        return caller;
    }

    @Transactional
    public UserDTO createUser(CreateUserRequest request, String tokenHeader) {
        User caller = requireAuthenticatedCaller(tokenHeader);
        if (caller.getRole() != Role.ADMIN && caller.getRole() != Role.MANAGER) {
            throw new UnauthorizedException("Bạn không có quyền tạo tài khoản nhân viên.");
        }
        if (caller.getRole() == Role.MANAGER && request.getRole() == Role.ADMIN) {
            throw new BadRequestException("Người điều phối (MANAGER) chỉ có quyền tạo tài khoản Tài xế hoặc Điều phối viên, không được phép tạo Quản trị viên (ADMIN)!");
        }
        return createUserInternal(request);
    }

    @Transactional
    public UserDTO updateUser(Long id, UpdateUserRequest request, String tokenHeader) {
        User caller = requireAuthenticatedCaller(tokenHeader);
        User user = userRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy nhân viên với ID: " + id));

        boolean isSelf = caller.getId().equals(id);
        if (caller.getRole() == Role.DRIVER) {
            if (!isSelf) {
                throw new UnauthorizedException("Bạn chỉ có quyền chỉnh sửa thông tin cá nhân của chính mình.");
            }
            if (request.getRole() != null && request.getRole() != user.getRole()) {
                throw new UnauthorizedException("Bạn không có quyền thay đổi vai trò tài khoản.");
            }
        } else if (caller.getRole() == Role.MANAGER) {
            if (user.getRole() == Role.ADMIN) {
                throw new BadRequestException("Người điều phối (MANAGER) không có quyền chỉnh sửa tài khoản Quản trị viên (ADMIN)!");
            }
            if (request.getRole() == Role.ADMIN) {
                throw new BadRequestException("Người điều phối (MANAGER) chỉ có quyền phân quyền Tài xế hoặc Điều phối viên, không được phép chuyển quyền lên Quản trị viên (ADMIN)!");
            }
        }

        if (request.getFullName() != null && !request.getFullName().trim().isEmpty()) {
            user.setFullName(request.getFullName().trim());
        }
        if (request.getEmail() != null && !request.getEmail().trim().isEmpty()) {
            String email = request.getEmail().trim();
            if (!EMAIL_PATTERN.matcher(email).matches()) {
                throw new BadRequestException("Địa chỉ email không hợp lệ");
            }
            if (!email.equalsIgnoreCase(user.getEmail()) && userRepository.existsByEmail(email)) {
                throw new BadRequestException("Email này đã được sử dụng bởi một nhân viên khác");
            }
            user.setEmail(email);
        }
        if (request.getPhone() != null) {
            if (!request.getPhone().trim().isEmpty() && !PHONE_PATTERN.matcher(request.getPhone().trim()).matches()) {
                throw new BadRequestException("Số điện thoại không hợp lệ (10 chữ số bắt đầu bằng 0)");
            }
            user.setPhone(request.getPhone().trim());
        }
        if (request.getRole() != null) {
            user.setRole(request.getRole());
        }
        if (user.getRole() == Role.DRIVER) {
            if (request.getDriverLicenseClass() != null) {
                user.setDriverLicenseClass(request.getDriverLicenseClass());
            }
            if (request.getDriverLicenseNumber() != null) {
                user.setDriverLicenseNumber(request.getDriverLicenseNumber());
            }
        } else {
            user.setDriverLicenseClass(null);
            user.setDriverLicenseNumber(null);
        }
        if (request.getPassword() != null && !request.getPassword().trim().isEmpty()) {
            if (request.getPassword().trim().length() < 6) {
                throw new BadRequestException("Mật khẩu mới phải có tối thiểu 6 ký tự");
            }
            user.setPassword(passwordEncoder.encode(request.getPassword().trim()));
        }

        User updated = userRepository.save(user);
        return UserDTO.fromEntity(updated);
    }

    @Transactional
    public UserDTO updateStatus(Long id, UserStatus status, String tokenHeader) {
        User caller = requireAuthenticatedCaller(tokenHeader);
        if (caller.getRole() != Role.ADMIN && caller.getRole() != Role.MANAGER) {
            throw new UnauthorizedException("Bạn không có quyền thay đổi trạng thái tài khoản.");
        }
        User user = userRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy nhân viên với ID: " + id));

        if (caller.getId().equals(id) && status == UserStatus.LOCKED) {
            throw new BadRequestException("Bạn không thể tự khóa tài khoản của chính mình!");
        }
        if (caller.getRole() == Role.MANAGER && user.getRole() == Role.ADMIN) {
            throw new BadRequestException("Người điều phối (MANAGER) không có quyền khóa hoặc mở khóa tài khoản Quản trị viên (ADMIN)!");
        }

        user.setStatus(status);
        User updated = userRepository.save(user);
        return UserDTO.fromEntity(updated);
    }

    @Transactional
    public void deleteUser(Long id, String tokenHeader) {
        User caller = requireAuthenticatedCaller(tokenHeader);
        if (caller.getRole() != Role.ADMIN && caller.getRole() != Role.MANAGER) {
            throw new UnauthorizedException("Bạn không có quyền xóa tài khoản nhân viên.");
        }
        if (caller.getId().equals(id)) {
            throw new BadRequestException("Bạn không thể tự xóa tài khoản của chính mình!");
        }
        User user = userRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy nhân viên với ID: " + id));

        if (caller.getRole() == Role.MANAGER && user.getRole() == Role.ADMIN) {
            throw new BadRequestException("Người điều phối (MANAGER) không có quyền xóa tài khoản Quản trị viên (ADMIN)!");
        }

        userRepository.deleteById(id);
    }

    public List<UserDTO> getAvailableDrivers(String tokenHeader) {
        requireAuthenticatedCaller(tokenHeader);
        return userRepository.findAllByRoleAndStatus(Role.DRIVER, UserStatus.ACTIVE).stream()
                .map(UserDTO::fromEntity)
                .collect(Collectors.toList());
    }
}
