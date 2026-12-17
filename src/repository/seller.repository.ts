import { prisma } from "../database/prisma.js";
import type { createSellerApplication } from "../types/seller.js";
import type { ApplicationReviewAction, DocumentReviewStatus } from "../generated/prisma/index.js";
import { SellerApplicationConflict } from "../errorHandler/ApplicationError.js";

type SellerStatus = "pending" | "approved" | "rejected";

export class SellerRepository {

  
  async findMany(
    status: SellerStatus | undefined,
    skip: number,
    take: number
  ) {
    return prisma.sellerApplication.findMany({
      where: status ? { status } : {},
      skip,
      take,
      include: {
        documents: {
          select: {
            id: true,
            type: true,
            status: true,
            uploadedAt: true,
            rejectionReason: true,
          },
        },
        reviews: { orderBy: { createdAt: "desc" } },
      },
      orderBy: {
        createdAt: "desc",
      },
    });
  }

  async count(status?: SellerStatus) {
    return prisma.sellerApplication.count({ where: status ? { status } : {} });
  }

  async countByStatus() {
    const result = await prisma.sellerApplication.groupBy({
      by: ["status"],
      _count: {
        _all: true,
      },
    });

    const counts = {
      all: 0,
      pending: 0,
      approved: 0,
      rejected: 0,
    };

    for (const item of result) {
      counts[item.status] = item._count._all;
      counts.all += item._count._all;
    }

    return counts;
  }

  async findByUserId(applicantUserId: string){
    return prisma.sellerApplication.findUnique({
      where: { applicantUserId },
      include: {
        documents: { orderBy: { uploadedAt: "asc" } },
        reviews: { orderBy: { createdAt: "desc" } },
      },
    });
  }

  async findById(id: string) {
    return prisma.sellerApplication.findUnique({
      where: { id },
      include: {
        documents: { orderBy: { uploadedAt: "asc" } },
        reviews: { orderBy: { createdAt: "desc" } },
      },
    });
  }

  async getApprovedBusinessDetails(applicantUserId: string) {
    return prisma.sellerApplication.findFirst({
      where: {
        applicantUserId,
        status: "approved",
      },
      select: {
        businessType: true,
        taxId: true,
        registrationNumber: true,
      },
    });
  }

  async create(application:createSellerApplication){
    const { userId,comments,store } = application;
    
    return prisma.$transaction(async (tx) =>{
        const sellerApplication = await tx.sellerApplication.create({
            data:{
                applicantUserId:userId,
                businessType:store.businessType,
                comments: comments ?? null,
                location:store.location,
                taxId:store.taxId?? null,
                registrationNumber:store.registrationNumber?? null,
                storeName:store.storeName ?? store.name ?? null,
            }
        })

        const documents = application.documents ?? store.documents ?? [];
        if(documents.length > 0){
            await tx.sellerApplicationDocument.createMany({
                data: documents.map((doc) => ({
                    applicationId: sellerApplication.id,
                    type: doc.type,
                    fileUrl: doc.fileUrl,
                }))
            })
        }

        return tx.sellerApplication.findUniqueOrThrow({
          where: { id: sellerApplication.id },
          include: { documents: true, reviews: true },
        });
    })
  }

  async replaceApplication(application: createSellerApplication) {
    const { userId, comments, store } = application;
    const documents = application.documents ?? store.documents ?? [];
    return prisma.$transaction(async (tx) => {
      const current = await tx.sellerApplication.findUnique({
        where: { applicantUserId: userId },
      });
      if (!current) throw new Error("Seller application disappeared during update");
      if (current.status === "approved") {
        throw new SellerApplicationConflict("An approved seller application cannot be changed");
      }

      const updated = await tx.sellerApplication.update({
        where: { id: current.id },
        data: {
          status: "pending",
          comments: comments ?? null,
          storeName: store.storeName ?? store.name ?? null,
          location: store.location,
          businessType: store.businessType,
          taxId: store.taxId ?? null,
          registrationNumber: store.registrationNumber ?? null,
          verifiedAt: null,
          approvedAt: null,
          approvedByAdminId: null,
          rejectionReason: null,
        },
      });
      await tx.sellerApplicationDocument.deleteMany({
        where: { applicationId: updated.id },
      });
      if (documents.length > 0) {
        await tx.sellerApplicationDocument.createMany({
          data: documents.map((doc) => ({
            applicationId: updated.id,
            type: doc.type,
            fileUrl: doc.fileUrl,
          })),
        });
      }

      return tx.sellerApplication.findUniqueOrThrow({
        where: { id: updated.id },
        include: { documents: true, reviews: { orderBy: { createdAt: "desc" } } },
      });
    });
  }

  async updateDocumentReview(
    applicationId: string,
    documentId: string,
    status: Exclude<DocumentReviewStatus, "pending">,
    rejectionReason?: string,
  ) {
    const document = await prisma.sellerApplicationDocument.findFirst({
      where: { id: documentId, applicationId },
      include: { application: { select: { status: true } } },
    });
    if (!document) return null;
    if (document.application.status !== "pending") {
      throw new SellerApplicationConflict("Documents can only be reviewed while the application is pending");
    }

    return prisma.sellerApplicationDocument.update({
      where: { id: documentId },
      data: {
        status,
        rejectionReason: status === "rejected" ? rejectionReason ?? null : null,
      },
    });
  }

  async recordApplicationReview(
    applicationId: string,
    adminId: string,
    action: ApplicationReviewAction,
    reason?: string,
  ) {
    return prisma.$transaction(async (tx) => {
      const current = await tx.sellerApplication.findUnique({
        where: { id: applicationId },
      });
      if (!current) return null;

      if (action === "approved" && current.status === "approved") {
        return tx.sellerApplication.findUniqueOrThrow({
          where: { id: applicationId },
          include: { documents: true, reviews: { orderBy: { createdAt: "desc" } } },
        });
      }
      if (current.status !== "pending") {
        throw new SellerApplicationConflict("Only pending applications can be reviewed");
      }
      if (action === "approved") {
        const documentCount = await tx.sellerApplicationDocument.count({
          where: { applicationId, status: "approved" },
        });
        const unreviewedDocumentCount = await tx.sellerApplicationDocument.count({
          where: { applicationId, status: { not: "approved" } },
        });
        if (documentCount === 0 || unreviewedDocumentCount > 0) {
          throw new SellerApplicationConflict("All verification documents must be approved first");
        }
      }

      const reviewedAt = new Date();
      const updated = await tx.sellerApplication.update({
        where: { id: applicationId },
        data: {
          status: action,
          verifiedAt: reviewedAt,
          ...(action === "approved"
            ? { approvedAt: reviewedAt, approvedByAdminId: adminId, rejectionReason: null }
            : { approvedAt: null, approvedByAdminId: null, rejectionReason: reason ?? null }),
        },
      });
      await tx.sellerApplicationReview.create({
        data: {
          applicationId,
          adminId,
          action,
          reason: reason ?? null,
        },
      });

      return tx.sellerApplication.findUniqueOrThrow({
        where: { id: updated.id },
        include: { documents: true, reviews: { orderBy: { createdAt: "desc" } } },
      });
    });
  }
}