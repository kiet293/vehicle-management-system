import React, { useState, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { Sidebar } from '../components/common/Sidebar';
import { Navbar } from '../components/common/Navbar';

interface MainLayoutProps {
  children: React.ReactNode;
}

export const MainLayout: React.FC<MainLayoutProps> = ({ children }) => {
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    return localStorage.getItem('vms_sidebar_collapsed') === 'true';
  });
  const [isOpenMobile, setIsOpenMobile] = useState<boolean>(false);
  const location = useLocation();
  const currentPath = location.pathname;
  const contentColumnRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    contentColumnRef.current?.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [location.pathname, location.search]);

  const toggleCollapse = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem('vms_sidebar_collapsed', String(next));
      return next;
    });
  };

  interface PageInfo {
    breadcrumb: string;
    title: string;
    subtitle: string;
  }

  const getPageInfo = (path: string): PageInfo => {
    if (path === '/') {
      return {
        breadcrumb: 'Dashboard',
        title: 'Dashboard',
        subtitle: 'Tổng quan hoạt động đội xe, chi phí vận hành và hiệu suất khai thác',
      };
    }
    if (path.startsWith('/vehicles')) {
      return {
        breadcrumb: 'Quản lý Đội xe',
        title: 'Quản lý Đội xe Doanh nghiệp',
        subtitle: 'Hồ sơ kỹ thuật, danh mục phương tiện, trạng thái vận hành và điều phối tài xế',
      };
    }
    if (path.startsWith('/trips')) {
      return {
        breadcrumb: 'Lịch xe',
        title: 'Lịch xe & Điều phối Chuyến',
        subtitle: 'Xe trống / đang chạy / bảo dưỡng theo ngày và lịch sử chuyến đi toàn đội xe',
      };
    }
    if (path.startsWith('/costs')) {
      return {
        breadcrumb: 'Quản lý Chi phí',
        title: 'Kê khai & Chi phí Vận hành',
        subtitle: 'Theo dõi chi phí nhiên liệu, vé cầu đường, bảo dưỡng định kỳ và quét hóa đơn AI OCR',
      };
    }
    if (path.startsWith('/maintenance')) {
      return {
        breadcrumb: 'Bảo trì & Bảo dưỡng',
        title: 'Bảo trì & Bảo dưỡng Định kỳ',
        subtitle: 'Giám sát hạn mức km bảo dưỡng (5.000 km), tình trạng kỹ thuật và lịch sử sửa chữa',
      };
    }
    if (path.startsWith('/users')) {
      return {
        breadcrumb: 'Nhân sự & Tài xế',
        title: 'Quản lý Nhân sự & Phân quyền',
        subtitle: 'Danh sách cán bộ điều phối, hồ sơ tài xế, bằng lái và phân quyền hệ thống',
      };
    }
    if (path.startsWith('/emails')) {
      return {
        breadcrumb: 'Nhật ký Cảnh báo',
        title: 'Nhật ký Cảnh báo & Thông báo Email',
        subtitle: 'Tự động gửi cảnh báo bảo dưỡng, thông báo sự cố và lịch sử gửi thư',
      };
    }
    if (path.startsWith('/profile')) {
      return {
        breadcrumb: 'Hồ sơ & Hệ thống',
        title: 'Hồ sơ Cá nhân & Cài đặt',
        subtitle: 'Thông tin tài khoản, giấy phép lái xe và cập nhật mật khẩu bảo mật',
      };
    }
    return {
      breadcrumb: 'Hệ thống VMS',
      title: 'Hệ thống Quản lý Đội xe VMS',
      subtitle: 'Hệ thống quản lý đội xe phân tán Cloud VMS',
    };
  };

  const pageInfo = getPageInfo(currentPath);

  const handleToggleSidebar = () => {
    if (window.innerWidth <= 768) {
      setIsOpenMobile((prev) => !prev);
    } else {
      toggleCollapse();
    }
  };

  return (
    <div className="vms-layout-root">
      {/* Top subtle blue progress indicator */}
      <div
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          height: '2px',
          background: 'var(--gradient-brand)',
          zIndex: 99999,
        }}
      />

      <Sidebar
        currentPath={currentPath}
        isCollapsed={isCollapsed}
        onToggleCollapse={toggleCollapse}
        isOpenMobile={isOpenMobile}
        onCloseMobile={() => setIsOpenMobile(false)}
      />

      <div ref={contentColumnRef} className="vms-content-column">
        <Navbar
          onToggleSidebar={handleToggleSidebar}
          isSidebarCollapsed={isCollapsed}
          pageTitle={pageInfo.title}
          pageSubtitle={pageInfo.subtitle}
          breadcrumbLabel={pageInfo.breadcrumb}
        />

        <main className="vms-main-content">
          <div className="vms-page-header">
            <div>
              <h2 className="vms-page-header-title">{pageInfo.title}</h2>
              <p className="vms-page-header-subtitle">{pageInfo.subtitle}</p>
            </div>
          </div>
          {children}
        </main>
      </div>
    </div>
  );
};

export default MainLayout;
