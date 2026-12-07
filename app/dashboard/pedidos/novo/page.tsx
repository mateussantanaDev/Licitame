"use client"

import type React from "react"

import { useState, useEffect, useMemo } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { useSuppliers } from "@/lib/suppliers-provider"
import { useContracts } from "@/lib/contracts-provider"
import { useProducts } from "@/lib/products-provider"
import { useOrders, isVehicleRentalOrder, type OrderItem } from "@/lib/orders-provider"
import { useReports } from "@/lib/reports-provider"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { DatePicker } from "@/components/ui/date-picker"
import { LoadingSpinner } from "@/components/loading-spinner"
import {
  ArrowLeft,
  ArrowRight,
  Building,
  Car,
  Check,
  ChevronRight,
  ClipboardList,
  FileText,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Save,
  ShoppingCart,
  Trash2,
  Truck,
  AlertCircle,
  AlertTriangle,
  Search,
  X,
} from "lucide-react"
import { formatCurrency, formatCpfCnpj } from "@/lib/utils"
import { removeAccents } from "@/lib/cost-base-utils"

// Tipos
type Step = "contract" | "supplier" | "products" | "review"
type OrderStatus = "rascunho" | "pendente" | "em separação" | "realizado" | "entregue" | "concluído" | "cancelado"

interface OrderProduct {
  id: string
  quantity: number
  unitPrice: number
  totalPrice: number
}

interface RentalFormItem {
  id: string
  contractItemId: string
  name: string
  competenceMonth: string
  vehicleQuantity: string
  monthlyKm: string
  estimatedKm: string
  unitPrice: string
  excessKmPrice: string
  monthlyGlobalPrice: string
  manualGlobalPrice: boolean
}

const getDefaultCompetence = () => {
  const now = new Date()
  return `${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()}`
}

const createEmptyRentalItem = (competence: string = getDefaultCompetence()): RentalFormItem => ({
  id: `rental_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
  contractItemId: "",
  name: "",
  competenceMonth: competence,
  vehicleQuantity: "1",
  monthlyKm: "",
  estimatedKm: "",
  unitPrice: "",
  excessKmPrice: "",
  monthlyGlobalPrice: "",
  manualGlobalPrice: false,
})

interface OrderFormData {
  requestedBy: string
  department: string
  deliveryDate: Date
  priority: "low" | "medium" | "high"
  deliveryAddress: string
  notes: string
}

interface SupplierMatch {
  supplier: any
  matchedProducts: string[]
  matchPercentage: number
}

export default function NovoPedidoPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { suppliers, isLoading: isSuppliersLoading } = useSuppliers()
  const { contracts, isLoading: isContractsLoading } = useContracts()
  const { products, isLoading: isProductsLoading } = useProducts()
  const { addOrder, updateOrder, orders, isLoading: isOrdersLoading } = useOrders()
  const { generateOrderExtrapolationReport } = useReports()

  // Estados
  const [currentStep, setCurrentStep] = useState<Step>("contract")
  const [selectedContractId, setSelectedContractId] = useState<string>("")
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>("")
  const [selectedProducts, setSelectedProducts] = useState<OrderProduct[]>([])
  const [formData, setFormData] = useState<OrderFormData>({
    requestedBy: "",
    department: "",
    deliveryDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    priority: "medium",
    deliveryAddress: "",
    notes: "",
  })
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [showOrderSummary, setShowOrderSummary] = useState(false)
  const [orderNumber, setOrderNumber] = useState("")
  const [isNavigating, setIsNavigating] = useState(false)
  const [availableSuppliers, setAvailableSuppliers] = useState<SupplierMatch[]>([])
  const [contractHasSupplier, setContractHasSupplier] = useState(false)
  
  // Estados para edição, pesquisa e modo locação de veículos
  const [editOrderId, setEditOrderId] = useState<string | null>(null)
  const [contractSearchQuery, setContractSearchQuery] = useState("")
  const [supplierSearchQuery, setSupplierSearchQuery] = useState("")
  const [productSearchQuery, setProductSearchQuery] = useState("")
  const [isVehicleRental, setIsVehicleRental] = useState(false)
  const [rentalItems, setRentalItems] = useState<RentalFormItem[]>([])

  // Dados derivados
  const selectedContract = contracts.find((c) => c.id === selectedContractId)
  const selectedSupplier = useMemo(() => {
    const found = suppliers.find((s) => s.id === selectedSupplierId)
    if (found) return found
    if (selectedSupplierId === "__contract_company__" && selectedContract?.company) {
      return {
        id: "__contract_company__",
        name: selectedContract.company,
        cnpj: formatCpfCnpj(selectedContract.cnpj) || "Não informado",
        category: "Fornecedor do Contrato",
        contactPhone: "-",
        email: "-",
        address: "-",
        city: "",
        state: "",
        zipCode: "",
        contactName: "-",
        rating: 5,
      }
    }
    return undefined
  }, [suppliers, selectedSupplierId, selectedContract])

  // Filtro de contratos com diagnóstico
  const availableContracts = contracts.filter(
    (contract) => contract.status === "ativo" && new Date(contract.expirationDate) > new Date(),
  )

  // Filtro de contratos por pesquisa (nome da empresa/fornecedor, número, secretaria, descrição e CNPJ)
  const filteredAvailableContracts = useMemo(() => {
    if (!contractSearchQuery.trim()) return availableContracts

    const query = removeAccents(contractSearchQuery.toLowerCase().trim())
    const digits = contractSearchQuery.replace(/\D/g, "")

    return availableContracts.filter((contract) => {
      const supplier =
        suppliers.find((s) => s.id === contract.supplierId) ||
        suppliers.find((s) => s.name?.toLowerCase().trim() === contract.company?.toLowerCase().trim())

      const num = removeAccents(contract.number?.toLowerCase() || "")
      const comp = removeAccents(contract.company?.toLowerCase() || "")
      const suppName = removeAccents(supplier?.name?.toLowerCase() || "")
      const desc = removeAccents(contract.description?.toLowerCase() || "")
      const costBase = removeAccents(contract.costBase?.toLowerCase() || "")
      const cnpj = (contract.cnpj || supplier?.cnpj || "").replace(/\D/g, "")

      return (
        num.includes(query) ||
        comp.includes(query) ||
        suppName.includes(query) ||
        desc.includes(query) ||
        costBase.includes(query) ||
        (digits.length >= 3 && cnpj.includes(digits))
      )
    })
  }, [availableContracts, contractSearchQuery, suppliers])

  // Filtro de fornecedores sugeridos na Etapa 2
  const filteredAvailableSuppliers = useMemo(() => {
    if (!supplierSearchQuery.trim()) return availableSuppliers

    const query = removeAccents(supplierSearchQuery.toLowerCase().trim())
    const digits = supplierSearchQuery.replace(/\D/g, "")

    return availableSuppliers.filter((match) => {
      const sName = removeAccents(match.supplier?.name?.toLowerCase() || "")
      const sCat = removeAccents(match.supplier?.category?.toLowerCase() || "")
      const sCnpj = (match.supplier?.cnpj || "").replace(/\D/g, "")

      return (
        sName.includes(query) ||
        sCat.includes(query) ||
        (digits.length >= 3 && sCnpj.includes(digits))
      )
    })
  }, [availableSuppliers, supplierSearchQuery])

  // Efeito para logar estado dos contratos
  useEffect(() => {
    const now = new Date()
    const contractDiagnostics = contracts.map(c => {
      const isActive = c.status === "ativo"
      const notExpired = new Date(c.expirationDate) > now
      const isAvailable = isActive && notExpired
      
      return {
        id: c.id,
        numero: c.number,
        status: c.status,
        vencimento: c.expirationDate,
        statusAtivo: isActive,
        naoVencido: notExpired,
        disponivel: isAvailable,
        msgDiagnostico: !isActive ? `Status não é 'ativo' (atual: ${c.status})` : !notExpired ? `Contrato vencido em ${new Date(c.expirationDate).toLocaleDateString('pt-BR')}` : "✓ Disponível"
      }
    })
    
    console.log("[NovoPedidoPage] Diagnóstico de Contratos:", {
      totalContratos: contracts.length,
      isLoadingContratos: isContractsLoading,
      disponiveisParaPedido: availableContracts.length,
      detalhes: contractDiagnostics,
    })
  }, [contracts, availableContracts, isContractsLoading])

  // Carregar dados para edição de pedido se editOrderId estiver presente na URL
  useEffect(() => {
    const editId = searchParams.get("edit")
    if (editId && orders.length > 0 && contracts.length > 0) {
      setEditOrderId(editId)
      const orderToEdit = orders.find((o) => o.id === editId)
      if (orderToEdit) {
        setSelectedContractId(orderToEdit.contractId)
        
        // Buscar fornecedor a partir do contrato
        const contract = contracts.find((c) => c.id === orderToEdit.contractId)
        if (contract && contract.supplierId) {
          setSelectedSupplierId(contract.supplierId)
        }

        if (isVehicleRentalOrder(orderToEdit)) {
          setIsVehicleRental(true)
          setRentalItems(
            orderToEdit.items.map((item) => {
              const vQty = item.vehicleQuantity ?? item.quantity ?? 1
              const unit = item.unitPrice ?? 0
              const globalVal = item.monthlyGlobalPrice ?? item.totalPrice ?? 0
              const isManual = Math.abs(globalVal - vQty * unit) > 0.01
              return {
                id: item.id || `rental_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
                contractItemId: item.contractItemId || "",
                name: item.name || "",
                competenceMonth: item.competenceMonth || getDefaultCompetence(),
                vehicleQuantity: String(vQty),
                monthlyKm: item.monthlyKm !== undefined ? String(item.monthlyKm) : "0",
                estimatedKm: item.estimatedKm !== undefined ? String(item.estimatedKm) : "0",
                unitPrice: String(unit),
                excessKmPrice:
                  item.excessKmPrice !== undefined && item.excessKmPrice !== null ? String(item.excessKmPrice) : "",
                monthlyGlobalPrice: String(globalVal),
                manualGlobalPrice: isManual,
              }
            })
          )
          setSelectedProducts([])
        } else {
          setIsVehicleRental(false)
          setRentalItems([])
          setSelectedProducts(
            orderToEdit.items.map((item) => ({
              id: item.contractItemId,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              totalPrice: item.totalPrice,
            }))
          )
        }
        
        setFormData({
          requestedBy: orderToEdit.requestedBy || "",
          department: orderToEdit.requestedByDepartment || "",
          deliveryDate: orderToEdit.deliveryDate
            ? new Date(orderToEdit.deliveryDate)
            : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          priority: orderToEdit.priority || "medium",
          deliveryAddress: orderToEdit.requestedFor || "",
          notes: orderToEdit.notes || "",
        })
        
        setOrderNumber(orderToEdit.number)
        setCurrentStep("products")
      }
    }
  }, [searchParams, orders, contracts])

  const orderToEdit = editOrderId ? orders.find((o) => o.id === editOrderId) : null

  const availableProducts = selectedContract
    ? products.filter((product) => selectedContract.productIds?.includes(product.id))
    : []

  const filteredContractItems = selectedContract?.items
    .filter((item) => 
      item.name.toLowerCase().includes(productSearchQuery.toLowerCase()) ||
      item.description.toLowerCase().includes(productSearchQuery.toLowerCase())
    )
    .sort((a, b) => {
      const aQty = selectedProducts.find((p) => p.id === a.id)?.quantity || 0
      const bQty = selectedProducts.find((p) => p.id === b.id)?.quantity || 0
      if (aQty > 0 && bQty === 0) return -1
      if (aQty === 0 && bQty > 0) return 1
      return 0
    }) || []

  const selectedProductsWithDetails = selectedProducts.map((sp) => {
    const productDetails = products.find((p) => p.id === sp.id)
    const contractItem = selectedContract?.items.find((item) => item.id === sp.id)
    const originalQty = orderToEdit?.items.find((item) => item.contractItemId === sp.id)?.quantity || 0
    return {
      ...sp,
      name: productDetails?.name || contractItem?.name || "",
      description: productDetails?.description || contractItem?.description || "",
      code: productDetails?.sku || "",
      unit: productDetails?.unit || "",
      availableQuantity: contractItem ? contractItem.quantity - contractItem.usedQuantity + originalQty : 0,
    }
  })

  const isRentalFormValid =
    rentalItems.length > 0 &&
    rentalItems.every((r) => {
      const hasName = r.name.trim().length > 0
      const hasComp = r.competenceMonth.trim().length > 0
      const vQty = Number(r.vehicleQuantity)
      const mKm = Number(r.monthlyKm)
      const eKm = Number(r.estimatedKm)
      const unit = Number(r.unitPrice)
      const globalVal = Number(r.monthlyGlobalPrice)
      const excessOk = r.excessKmPrice.trim() === "" || (!Number.isNaN(Number(r.excessKmPrice)) && Number(r.excessKmPrice) >= 0)
      return (
        hasName &&
        hasComp &&
        !Number.isNaN(vQty) &&
        vQty > 0 &&
        r.monthlyKm.trim() !== "" &&
        !Number.isNaN(mKm) &&
        mKm >= 0 &&
        r.estimatedKm.trim() !== "" &&
        !Number.isNaN(eKm) &&
        eKm >= 0 &&
        r.unitPrice.trim() !== "" &&
        !Number.isNaN(unit) &&
        unit >= 0 &&
        !Number.isNaN(globalVal) &&
        globalVal > 0 &&
        excessOk
      )
    })

  const rentalTotals = useMemo(() => {
    return rentalItems.reduce(
      (acc, r) => ({
        vehicles: acc.vehicles + (Number(r.vehicleQuantity) || 0),
        monthlyKm: acc.monthlyKm + (Number(r.monthlyKm) || 0),
        estimatedKm: acc.estimatedKm + (Number(r.estimatedKm) || 0),
        globalPrice: acc.globalPrice + (Number(r.monthlyGlobalPrice) || 0),
      }),
      { vehicles: 0, monthlyKm: 0, estimatedKm: 0, globalPrice: 0 }
    )
  }, [rentalItems])

  const totalOrderValue = isVehicleRental
    ? rentalTotals.globalPrice
    : selectedProducts.reduce((sum, product) => sum + product.totalPrice, 0)

  const originalOrderValue = orderToEdit ? orderToEdit.totalValue : 0
  const contractAvailableLimit = selectedContract
    ? selectedContract.value - selectedContract.usedValue + originalOrderValue
    : 0

  const remainingAfterOrder = contractAvailableLimit - totalOrderValue
  const isOverLimit = remainingAfterOrder < 0

  // Função para encontrar fornecedores compatíveis
  const findCompatibleSuppliers = (contractId: string) => {
    const contract = contracts.find((c) => c.id === contractId)
    if (!contract || !contract.items.length) return []

    const contractItemNames = contract.items.map((item) => item.name.toLowerCase())

    const supplierMatches: SupplierMatch[] = suppliers
      .map((supplier) => {
        const supplierProducts = products.filter((p) => p.supplierId === supplier.id && p.active)

        const matchedProducts = supplierProducts.filter((product) => {
          const productName = product.name.toLowerCase()
          return contractItemNames.some((itemName) => {
            return productName.includes(itemName) || itemName.includes(productName)
          })
        })

        const matchPercentage = (matchedProducts.length / contract.items.length) * 100

        return {
          supplier,
          matchedProducts: matchedProducts.map((p) => p.name),
          matchPercentage,
        }
      })
      .filter((match) => match.matchPercentage > 0)
      .sort((a, b) => b.matchPercentage - a.matchPercentage)

    return supplierMatches
  }

  // Efeitos
  // Pré-selecionar contrato a partir do parâmetro de query
  useEffect(() => {
    const contractIdFromQuery = searchParams.get("contrato")
    if (contractIdFromQuery) {
      console.log("[NovoPedidoPage] Contrato recebido via query:", contractIdFromQuery)
      setSelectedContractId(contractIdFromQuery)
    }
  }, [searchParams])

  useEffect(() => {
    if (selectedContractId) {
      const contract = contracts.find((c) => c.id === selectedContractId)
      const contractCnpjDigits = (contract?.cnpj || "").replace(/\D/g, "")

      const matchedSupplier =
        (contract?.supplierId ? suppliers.find((s) => s.id === contract.supplierId) : undefined) ||
        (contract?.company ? suppliers.find((s) => s.name?.toLowerCase().trim() === contract.company?.toLowerCase().trim()) : undefined) ||
        (contractCnpjDigits.length >= 8
          ? suppliers.find((s) => (s.cnpj || "").replace(/\D/g, "") === contractCnpjDigits)
          : undefined)

      if (matchedSupplier) {
        setSelectedSupplierId(matchedSupplier.id)
        setContractHasSupplier(true)
        setAvailableSuppliers([])
      } else if (contract?.company) {
        setSelectedSupplierId("__contract_company__")
        setContractHasSupplier(true)
        setAvailableSuppliers([])
      } else {
        setSelectedSupplierId("")
        setContractHasSupplier(false)
        const compatibleSuppliers = findCompatibleSuppliers(selectedContractId)
        if (compatibleSuppliers.length > 0) {
          setAvailableSuppliers(compatibleSuppliers)
        } else {
          setAvailableSuppliers(
            suppliers
              .filter((s) => s.active !== false)
              .map((s) => ({
                supplier: s,
                matchedProducts: [],
                matchPercentage: 100,
              }))
          )
        }
      }

      if (!editOrderId) {
        setSelectedProducts([])
      }
    }
  }, [selectedContractId, contracts, suppliers, editOrderId])

  // Handlers de Locação de Veículos
  const handleToggleVehicleRental = (checked: boolean) => {
    setIsVehicleRental(checked)
    if (checked && rentalItems.length === 0) {
      setRentalItems([createEmptyRentalItem()])
    }
  }

  const handleAddRentalItem = () => {
    const lastComp = rentalItems[rentalItems.length - 1]?.competenceMonth || getDefaultCompetence()
    setRentalItems((prev) => [...prev, createEmptyRentalItem(lastComp)])
  }

  const handleRemoveRentalItem = (id: string) => {
    setRentalItems((prev) => (prev.length > 1 ? prev.filter((item) => item.id !== id) : prev))
  }

  const handleRentalItemChange = (id: string, field: keyof RentalFormItem, value: string) => {
    setRentalItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item
        const updated: RentalFormItem = { ...item, [field]: value }
        if (field === "monthlyGlobalPrice") {
          updated.manualGlobalPrice = true
        } else if ((field === "vehicleQuantity" || field === "unitPrice") && !item.manualGlobalPrice) {
          const qty = Number(updated.vehicleQuantity) || 0
          const unit = Number(updated.unitPrice) || 0
          if (updated.unitPrice.trim() !== "" && qty > 0) {
            updated.monthlyGlobalPrice = String(Number((qty * unit).toFixed(2)))
          }
        }
        return updated
      })
    )
  }

  const handleResetRentalGlobalPrice = (id: string) => {
    setRentalItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item
        const qty = Number(item.vehicleQuantity) || 0
        const unit = Number(item.unitPrice) || 0
        return {
          ...item,
          manualGlobalPrice: false,
          monthlyGlobalPrice: qty > 0 && item.unitPrice.trim() !== "" ? String(Number((qty * unit).toFixed(2))) : "",
        }
      })
    )
  }

  const handleApplyContractItemToRental = (rentalId: string, contractItemId: string) => {
    if (!selectedContract) return
    if (contractItemId === "__none__") {
      setRentalItems((prev) =>
        prev.map((item) => (item.id === rentalId ? { ...item, contractItemId: "" } : item))
      )
      return
    }
    const cItem = selectedContract.items.find((ci) => ci.id === contractItemId)
    if (!cItem) return
    setRentalItems((prev) =>
      prev.map((item) => {
        if (item.id !== rentalId) return item
        const qty = Number(item.vehicleQuantity) || 1
        const nextUnit = String(cItem.unitPrice ?? 0)
        return {
          ...item,
          contractItemId: cItem.id,
          name: cItem.name,
          unitPrice: nextUnit,
          monthlyGlobalPrice: item.manualGlobalPrice
            ? item.monthlyGlobalPrice
            : String(Number((qty * (cItem.unitPrice ?? 0)).toFixed(2))),
        }
      })
    )
  }

  // Handlers
  const handleBack = () => {
    if (currentStep === "supplier") {
      setCurrentStep("contract")
    } else if (currentStep === "products") {
      setCurrentStep("supplier")
    } else if (currentStep === "review") {
      setCurrentStep("products")
    } else if (showOrderSummary) {
      setShowOrderSummary(false)
    }
  }

  const handleNext = () => {
    if (currentStep === "contract" && selectedContractId) {
      setCurrentStep("supplier")
    } else if (currentStep === "supplier" && selectedSupplierId) {
      setCurrentStep("products")
    } else if (currentStep === "products") {
      if (!isVehicleRental && selectedProducts.length > 0) {
        setCurrentStep("review")
      } else if (isVehicleRental && isRentalFormValid) {
        setCurrentStep("review")
      }
    }
  }

  const validateDetailsForm = () => {
    return formData.requestedBy && formData.department && formData.deliveryAddress
  }

  const handleProductSelection = (productId: string, quantity: number) => {
    if (quantity <= 0) {
      setSelectedProducts((prev) => prev.filter((p) => p.id !== productId))
      return
    }

    const contractItem = selectedContract?.items.find((item) => item.id === productId)
    if (!contractItem) return

    const unitPrice = contractItem.unitPrice
    const totalPrice = unitPrice * quantity

    const existingProductIndex = selectedProducts.findIndex((p) => p.id === productId)

    if (existingProductIndex >= 0) {
      const updatedProducts = [...selectedProducts]
      updatedProducts[existingProductIndex] = {
        ...updatedProducts[existingProductIndex],
        quantity,
        unitPrice,
        totalPrice,
      }
      setSelectedProducts(updatedProducts)
    } else {
      setSelectedProducts([
        ...selectedProducts,
        {
          id: productId,
          quantity,
          unitPrice,
          totalPrice,
        },
      ])
    }
  }

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target
    setFormData((prev) => ({ ...prev, [name]: value }))
  }

  const handleSelectChange = (name: string, value: string) => {
    setFormData((prev) => ({ ...prev, [name]: value }))
  }

  const handleDateChange = (date: Date | undefined) => {
    if (date) {
      setFormData((prev) => ({ ...prev, deliveryDate: date }))
    }
  }

  const handleSubmitOrder = async (status: OrderStatus = "pendente") => {
    try {
      setIsSubmitting(true)

      const finalOrderNumber = editOrderId ? orderNumber : `PED-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 10000)).padStart(4, "0")}`
      if (!editOrderId) {
        setOrderNumber(finalOrderNumber)
      }

      const builtItems: OrderItem[] = isVehicleRental
        ? rentalItems.map((r) => {
            const vQty = Number(r.vehicleQuantity) || 1
            const unit = Number(r.unitPrice) || 0
            const globalPrice = Number(r.monthlyGlobalPrice) || 0
            const hasExcess = r.excessKmPrice.trim() !== ""
            return {
              id: r.id,
              contractItemId: r.contractItemId || "",
              name: r.name.trim(),
              quantity: vQty,
              unitPrice: unit,
              totalPrice: globalPrice,
              isVehicleRental: true,
              competenceMonth: r.competenceMonth.trim(),
              vehicleQuantity: vQty,
              monthlyKm: Number(r.monthlyKm) || 0,
              estimatedKm: Number(r.estimatedKm) || 0,
              ...(hasExcess ? { excessKmPrice: Number(r.excessKmPrice) } : {}),
              monthlyGlobalPrice: globalPrice,
            }
          })
        : selectedProductsWithDetails.map((product) => ({
            id: product.id,
            contractItemId: product.id,
            name: product.name,
            quantity: product.quantity,
            unitPrice: product.unitPrice,
            totalPrice: product.totalPrice,
          }))

      const orderData = {
        number: finalOrderNumber,
        contractId: selectedContractId,
        contractNumber: selectedContract?.number || "",
        date: editOrderId ? (orders.find(o => o.id === editOrderId)?.date || new Date().toISOString()) : new Date().toISOString(),
        requestedBy: formData.requestedBy,
        requestedByDepartment: formData.department,
        requestedFor: formData.deliveryAddress,
        items: builtItems,
        totalValue: totalOrderValue,
        status: status,
        orderType: (isVehicleRental ? "vehicle_rental" : "standard") as "standard" | "vehicle_rental",
        deliveryDate: formData.deliveryDate.toISOString(),
        priority: formData.priority,
        notes: formData.notes,
      }

      if (editOrderId) {
        await updateOrder(editOrderId, orderData)
      } else {
        await addOrder(orderData)
      }
      setShowOrderSummary(true)
    } catch (error) {
      console.error("Erro ao salvar pedido:", error)
      alert("Ocorreu um erro ao salvar o pedido. Por favor, tente novamente.")
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleSaveAsDraft = () => {
    handleSubmitOrder("rascunho")
  }

  const handlePrintOrder = () => {
    window.print()
  }

  const handleReturnToOrders = () => {
    setIsNavigating(true)
    if (editOrderId) {
      router.push(`/dashboard/pedidos/${editOrderId}`)
    } else {
      router.push("/dashboard/pedidos")
    }
  }

  const handleCancel = () => {
    setIsNavigating(true)
    if (editOrderId) {
      router.push(`/dashboard/pedidos/${editOrderId}`)
    } else {
      router.push("/dashboard/pedidos")
    }
  }

  const isLoading = isSuppliersLoading || isContractsLoading || isProductsLoading || isOrdersLoading

  // Renderização do resumo do pedido
  if (showOrderSummary) {
    return (
      <div className="container mx-auto py-6 space-y-6 print:p-6">
        <div className="flex items-center justify-between print:hidden">
          <Button variant="outline" onClick={handleBack}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            Voltar
          </Button>
          <div className="flex gap-2">
            {selectedContract && (
              <Button
                variant="destructive"
                onClick={() => {
                  const orderObj = orders.find((o) => o.number === orderNumber) || {
                    id: "temp",
                    number: orderNumber,
                    contractId: selectedContract.id,
                    contractNumber: selectedContract.number,
                    date: new Date().toISOString(),
                    requestedBy: formData.requestedBy,
                    requestedByDepartment: formData.department,
                    requestedFor: formData.deliveryAddress,
                    orderType: (isVehicleRental ? "vehicle_rental" : "standard") as "standard" | "vehicle_rental",
                    items: isVehicleRental
                      ? rentalItems.map((r) => ({
                          id: r.id,
                          contractItemId: r.contractItemId || "",
                          name: r.name.trim(),
                          quantity: Number(r.vehicleQuantity) || 1,
                          unitPrice: Number(r.unitPrice) || 0,
                          totalPrice: Number(r.monthlyGlobalPrice) || 0,
                          isVehicleRental: true,
                          competenceMonth: r.competenceMonth.trim(),
                          vehicleQuantity: Number(r.vehicleQuantity) || 1,
                          monthlyKm: Number(r.monthlyKm) || 0,
                          estimatedKm: Number(r.estimatedKm) || 0,
                          ...(r.excessKmPrice.trim() !== "" ? { excessKmPrice: Number(r.excessKmPrice) } : {}),
                          monthlyGlobalPrice: Number(r.monthlyGlobalPrice) || 0,
                        }))
                      : selectedProductsWithDetails.map((p) => ({
                          id: p.id,
                          contractItemId: p.id,
                          name: p.name,
                          quantity: p.quantity,
                          unitPrice: p.unitPrice,
                          totalPrice: p.totalPrice,
                        })),
                    totalValue: totalOrderValue,
                    status: "pendente" as const,
                  }
                  generateOrderExtrapolationReport(orderObj, selectedContract)
                }}
              >
                <FileText className="mr-2 h-4 w-4" />
                Relatório de Extrapolação (PDF)
              </Button>
            )}
            <Button variant="outline" onClick={handlePrintOrder}>
              <Printer className="mr-2 h-4 w-4" />
              Imprimir
            </Button>
            <Button onClick={handleReturnToOrders}>
              <Check className="mr-2 h-4 w-4" />
              Concluir
            </Button>
          </div>
        </div>

        {(isVehicleRental
          ? isOverLimit
          : selectedProductsWithDetails.some((p) => {
              const cItem = selectedContract?.items.find((ci) => ci.id === p.id)
              const availableBefore = cItem ? cItem.quantity - (cItem.usedQuantity - p.quantity) : 0
              return p.quantity > availableBefore
            })) && (
          <Alert variant="destructive" className="bg-red-50 border-red-200 text-red-900">
            <AlertTriangle className="h-5 w-5 text-red-600" />
            <AlertTitle className="font-bold text-red-900">Extrapolação de Limite Contratual Detectada</AlertTitle>
            <AlertDescription className="text-sm text-red-800">
              Este pedido ultrapassou a quantidade/saldo originalmente prevista no contrato. Conforme diretrizes, você pode emitir o relatório de extrapolação acima para instrução do processo contratual.
            </AlertDescription>
          </Alert>
        )}

        <Card className="print:border-none print:shadow-none">
          <CardContent className="p-6">
            <div className="mb-6 border-b pb-4 text-center">
              <h1 className="text-2xl font-bold">Pedido de Compra</h1>
              <p className="text-lg text-gray-600">Nº {orderNumber}</p>
              <p className="text-sm text-gray-500">Emitido em {new Date().toLocaleDateString("pt-BR")}</p>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <div>
                <h2 className="mb-2 text-lg font-semibold">Informações do Fornecedor</h2>
                <div className="rounded-md border p-4">
                  <p>
                    <strong>Fornecedor:</strong> {selectedSupplier?.name}
                  </p>
                  <p>
                    <strong>CNPJ:</strong> {selectedSupplier?.cnpj}
                  </p>
                  <p>
                    <strong>Telefone:</strong> {selectedSupplier?.contactPhone}
                  </p>
                  <p>
                    <strong>Email:</strong> {selectedSupplier?.email}
                  </p>
                  <p>
                    <strong>Endereço:</strong> {selectedSupplier?.address}
                  </p>
                </div>
              </div>

              <div>
                <h2 className="mb-2 text-lg font-semibold">Informações do Contrato</h2>
                <div className="rounded-md border p-4">
                  <p>
                    <strong>Contrato:</strong> {selectedContract?.number}
                  </p>
                  <p>
                    <strong>Valor Total:</strong> {formatCurrency(selectedContract?.value || 0)}
                  </p>
                  <p>
                    <strong>Valor Utilizado:</strong> {formatCurrency(selectedContract?.usedValue || 0)}
                  </p>
                  <p>
                    <strong>Saldo Disponível:</strong> {formatCurrency(contractAvailableLimit)}
                  </p>
                  <p>
                    <strong>Validade:</strong>{" "}
                    {new Date(selectedContract?.expirationDate || "").toLocaleDateString("pt-BR")}
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-6">
              <h2 className="mb-2 text-lg font-semibold">Informações do Pedido</h2>
              <div className="rounded-md border p-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <p>
                    <strong>Solicitante:</strong> {formData.requestedBy}
                  </p>
                  <p>
                    <strong>Departamento:</strong> {formData.department}
                  </p>
                  <p>
                    <strong>Data de Entrega:</strong> {formData.deliveryDate.toLocaleDateString("pt-BR")}
                  </p>
                  <p>
                    <strong>Prioridade:</strong>{" "}
                    {formData.priority === "high" ? "Alta" : formData.priority === "medium" ? "Média" : "Baixa"}
                  </p>
                  <p>
                    <strong>Endereço de Entrega:</strong> {formData.deliveryAddress}
                  </p>
                </div>
                {formData.notes && (
                  <div className="mt-4">
                    <p>
                      <strong>Observações:</strong>
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-sm">{formData.notes}</p>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-6">
              <div className="flex items-center gap-2 mb-2">
                <h2 className="text-lg font-semibold">
                  {isVehicleRental ? "Detalhamento da Locação de Veículos" : "Produtos"}
                </h2>
                {isVehicleRental && (
                  <Badge variant="secondary" className="text-xs">
                    Locação de Veículos
                  </Badge>
                )}
              </div>
              <div className="overflow-x-auto rounded-md border">
                {isVehicleRental ? (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Veículo / Descrição</TableHead>
                        <TableHead>Competência</TableHead>
                        <TableHead className="text-right">Qtd. Veículos</TableHead>
                        <TableHead className="text-right">Km Mensal</TableHead>
                        <TableHead className="text-right">Km Estimada</TableHead>
                        <TableHead className="text-right">Preço Unit.</TableHead>
                        <TableHead className="text-right">Valor Km Exced.</TableHead>
                        <TableHead className="text-right">Preço Mensal Global</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rentalItems.map((item) => (
                        <TableRow key={item.id}>
                          <TableCell className="font-medium">{item.name}</TableCell>
                          <TableCell>{item.competenceMonth}</TableCell>
                          <TableCell className="text-right">{Number(item.vehicleQuantity) || 0}</TableCell>
                          <TableCell className="text-right">
                            {(Number(item.monthlyKm) || 0).toLocaleString("pt-BR")} km
                          </TableCell>
                          <TableCell className="text-right">
                            {(Number(item.estimatedKm) || 0).toLocaleString("pt-BR")} km
                          </TableCell>
                          <TableCell className="text-right">{formatCurrency(Number(item.unitPrice) || 0)}</TableCell>
                          <TableCell className="text-right">
                            {item.excessKmPrice.trim() !== ""
                              ? formatCurrency(Number(item.excessKmPrice) || 0)
                              : "-"}
                          </TableCell>
                          <TableCell className="text-right font-medium">
                            {formatCurrency(Number(item.monthlyGlobalPrice) || 0)}
                          </TableCell>
                        </TableRow>
                      ))}
                      <TableRow>
                        <TableCell colSpan={7} className="text-right font-bold">
                          Valor Total do Pedido (Mensal Global):
                        </TableCell>
                        <TableCell className="text-right font-bold">{formatCurrency(totalOrderValue)}</TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Código</TableHead>
                        <TableHead>Produto</TableHead>
                        <TableHead>Quantidade</TableHead>
                        <TableHead>Unidade</TableHead>
                        <TableHead>Valor Unitário</TableHead>
                        <TableHead>Valor Total</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {selectedProductsWithDetails.map((product) => (
                        <TableRow key={product.id}>
                          <TableCell>{product.code}</TableCell>
                          <TableCell>
                            <div>
                              <p className="font-medium">{product.name}</p>
                              <p className="text-xs text-gray-500">{product.description}</p>
                            </div>
                          </TableCell>
                          <TableCell>{product.quantity}</TableCell>
                          <TableCell>{product.unit}</TableCell>
                          <TableCell>{formatCurrency(product.unitPrice)}</TableCell>
                          <TableCell>{formatCurrency(product.totalPrice)}</TableCell>
                        </TableRow>
                      ))}
                      <TableRow>
                        <TableCell colSpan={5} className="text-right font-bold">
                          Valor Total do Pedido:
                        </TableCell>
                        <TableCell className="font-bold">{formatCurrency(totalOrderValue)}</TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                )}
              </div>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-10 border-t pt-10 md:grid-cols-3">
              <div className="flex flex-col items-center">
                <div className="mb-2 h-0.5 w-48 bg-gray-300"></div>
                <p className="text-center text-sm">Assinatura do Solicitante</p>
              </div>
              <div className="flex flex-col items-center">
                <div className="mb-2 h-0.5 w-48 bg-gray-300"></div>
                <p className="text-center text-sm">Assinatura do Aprovador</p>
              </div>
              <div className="flex flex-col items-center">
                <div className="mb-2 h-0.5 w-48 bg-gray-300"></div>
                <p className="text-center text-sm">Assinatura do Fornecedor</p>
              </div>
            </div>

            <div className="mt-8 text-center text-xs text-gray-500">
              <p>
                Este documento foi gerado automaticamente pelo Sistema de Contratos em{" "}
                {new Date().toLocaleDateString("pt-BR")}.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  // Renderização principal
  return (
    <div className="container mx-auto py-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">
            {editOrderId ? `Editar Pedido #${orderNumber}` : "Novo Pedido"}
          </h1>
          <p className="text-gray-500">
            {editOrderId ? "Atualize as informações do pedido selecionado" : "Preencha as informações para criar um novo pedido"}
          </p>
        </div>
        <Button variant="outline" onClick={handleCancel} disabled={isNavigating}>
          {isNavigating ? <LoadingSpinner className="h-4 w-4 mr-2" /> : null}
          Cancelar
        </Button>
      </div>

      {isLoading ? (
        <div className="flex h-64 items-center justify-center">
          <LoadingSpinner className="h-8 w-8" />
          <span className="ml-2 text-sm text-muted-foreground">Carregando dados...</span>
        </div>
      ) : (
        <>
          {/* Indicador de progresso */}
          <div className="flex items-center justify-between">
            <div className="flex items-center w-full max-w-3xl mx-auto">
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-full border-2 ${
                  currentStep === "contract"
                    ? "border-primary bg-primary text-white"
                    : "border-primary bg-white text-primary"
                }`}
              >
                <FileText className="h-5 w-5" />
              </div>
              <div className={`h-1 flex-1 ${currentStep !== "contract" ? "bg-primary" : "bg-gray-200"}`}></div>

              <div
                className={`flex h-10 w-10 items-center justify-center rounded-full border-2 ${
                  currentStep === "supplier"
                    ? "border-primary bg-primary text-white"
                    : currentStep === "contract"
                      ? "border-gray-300 bg-white text-gray-500"
                      : "border-primary bg-white text-primary"
                }`}
              >
                <Building className="h-5 w-5" />
              </div>
              <div
                className={`h-1 flex-1 ${currentStep === "products" || currentStep === "review" ? "bg-primary" : "bg-gray-200"}`}
              ></div>

              <div
                className={`flex h-10 w-10 items-center justify-center rounded-full border-2 ${
                  currentStep === "products"
                    ? "border-primary bg-primary text-white"
                    : currentStep === "contract" || currentStep === "supplier"
                      ? "border-gray-300 bg-white text-gray-500"
                      : "border-primary bg-white text-primary"
                }`}
              >
                <ShoppingCart className="h-5 w-5" />
              </div>
              <div className={`h-1 flex-1 ${currentStep === "review" ? "bg-primary" : "bg-gray-200"}`}></div>

              <div
                className={`flex h-10 w-10 items-center justify-center rounded-full border-2 ${
                  currentStep === "review"
                    ? "border-primary bg-primary text-white"
                    : "border-gray-300 bg-white text-gray-500"
                }`}
              >
                <ClipboardList className="h-5 w-5" />
              </div>
            </div>
          </div>

          {/* Etapa 1: Seleção de Contrato */}
          {currentStep === "contract" && (
            <Card>
              <CardHeader>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <CardTitle>Selecione o Contrato</CardTitle>
                    <CardDescription>Escolha o contrato para este pedido</CardDescription>
                  </div>
                  {availableContracts.length > 0 && (
                    <Badge variant="outline" className="w-fit text-xs">
                      {filteredAvailableContracts.length} de {availableContracts.length} contrato{availableContracts.length !== 1 ? "s" : ""}
                    </Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                {isContractsLoading ? (
                  <div className="flex h-64 flex-col items-center justify-center text-center">
                    <LoadingSpinner className="h-12 w-12 text-blue-600 mb-4" />
                    <h3 className="text-lg font-medium">Carregando contratos...</h3>
                    <p className="text-sm text-gray-500">Aguarde enquanto buscamos os contratos disponíveis.</p>
                  </div>
                ) : availableContracts.length === 0 ? (
                  <>
                    <div className="flex h-64 flex-col items-center justify-center text-center">
                      <FileText className="mb-2 h-12 w-12 text-gray-300" />
                      <h3 className="text-lg font-medium">Nenhum contrato disponível</h3>
                      <p className="text-sm text-gray-500">Não há contratos ativos disponíveis para pedidos.</p>
                    </div>
                    {contracts.length > 0 && (
                      <div className="mt-4 text-xs text-gray-500 max-w-md rounded-lg bg-yellow-50 p-4 border border-yellow-200">
                        <p className="font-medium mb-2 text-yellow-900">📊 Diagnóstico:</p>
                        <p className="mb-2">Total de contratos carregados: <strong>{contracts.length}</strong></p>
                        <div className="text-left space-y-1 text-yellow-800">
                          {contracts.map((c) => {
                            const isActive = c.status === "ativo"
                            const notExpired = new Date(c.expirationDate) > new Date()
                            const reason = !isActive 
                              ? `Status: ${c.status}` 
                              : !notExpired 
                              ? `Vencido em ${new Date(c.expirationDate).toLocaleDateString('pt-BR')}`
                              : "Disponível"
                            return (
                              <p key={c.id} className="text-xs">
                                • {c.number}: {reason}
                              </p>
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="space-y-4">
                    {/* Barra de Pesquisa de Contratos / Fornecedor / Secretaria */}
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        type="search"
                        placeholder="Pesquisar por fornecedor, número do contrato, secretaria ou objeto..."
                        className="pl-9 pr-9 h-10"
                        value={contractSearchQuery}
                        onChange={(e) => setContractSearchQuery(e.target.value)}
                        autoFocus
                      />
                      {contractSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setContractSearchQuery("")}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                          aria-label="Limpar pesquisa"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    {filteredAvailableContracts.length === 0 ? (
                      <div className="flex h-40 flex-col items-center justify-center text-center border border-dashed rounded-lg p-6">
                        <Search className="h-8 w-8 text-muted-foreground mb-2" />
                        <h4 className="font-medium text-sm">Nenhum contrato encontrado</h4>
                        <p className="text-xs text-muted-foreground mt-1">
                          Nenhum resultado corresponde a &ldquo;{contractSearchQuery}&rdquo;.
                        </p>
                        <Button
                          variant="link"
                          size="sm"
                          onClick={() => setContractSearchQuery("")}
                          className="mt-2 text-xs"
                        >
                          Limpar busca
                        </Button>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {filteredAvailableContracts.map((contract) => {
                          const usedPercentage = contract.value > 0 ? (contract.usedValue / contract.value) * 100 : 0
                          const supplier =
                            suppliers.find((s) => s.id === contract.supplierId) ||
                            suppliers.find((s) => s.name?.toLowerCase().trim() === contract.company?.toLowerCase().trim())
                          const supplierDisplayName = supplier?.name || contract.company
                          const supplierCnpjDisplay = formatCpfCnpj(supplier?.cnpj || contract.cnpj)

                          return (
                            <div
                              key={contract.id}
                              className={`cursor-pointer rounded-lg border p-4 transition-all hover:border-primary hover:shadow-md ${
                                selectedContractId === contract.id ? "border-primary bg-primary/5 shadow-sm ring-1 ring-primary/20" : ""
                              }`}
                              onClick={() => setSelectedContractId(contract.id)}
                            >
                              <div className="flex items-start justify-between">
                                <div className="flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <h3 className="font-semibold text-base text-foreground">{contract.number}</h3>
                                    <Badge variant="outline">Ativo</Badge>
                                    {contract.costBase && (
                                      <Badge variant="secondary" className="text-xs">
                                        {contract.costBase}
                                      </Badge>
                                    )}
                                    {!supplierDisplayName && (
                                      <Badge variant="secondary" className="bg-yellow-100 text-yellow-800">
                                        Sem Fornecedor
                                      </Badge>
                                    )}
                                  </div>

                                  {contract.description && (
                                    <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{contract.description}</p>
                                  )}

                                  {supplierDisplayName ? (
                                    <div className="text-sm text-foreground mt-1.5 flex flex-wrap items-baseline gap-x-2">
                                      <span>
                                        <strong>Fornecedor:</strong> {supplierDisplayName}
                                      </span>
                                      {supplierCnpjDisplay && (
                                        <span className="text-xs text-muted-foreground">
                                          (CNPJ: {supplierCnpjDisplay})
                                        </span>
                                      )}
                                    </div>
                                  ) : (
                                    <p className="text-sm text-amber-600 mt-1 flex items-center gap-1">
                                      <AlertCircle className="h-4 w-4" />
                                      Você poderá escolher um fornecedor compatível na próxima etapa
                                    </p>
                                  )}
                                </div>
                                {selectedContractId === contract.id && (
                                  <div className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-white shrink-0 ml-2">
                                    <Check className="h-4 w-4" />
                                  </div>
                                )}
                              </div>

                              <div className="mt-3 pt-3 border-t space-y-2">
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-sm">
                                  <div>
                                    <span className="text-xs text-muted-foreground block">Vigência</span>
                                    <span className="font-medium text-xs">
                                      {new Date(contract.startDate).toLocaleDateString("pt-BR")} a{" "}
                                      {new Date(contract.expirationDate).toLocaleDateString("pt-BR")}
                                    </span>
                                  </div>

                                  <div>
                                    <span className="text-xs text-muted-foreground block">Valor Total</span>
                                    <span className="font-medium">{formatCurrency(contract.value)}</span>
                                  </div>

                                  <div>
                                    <span className="text-xs text-muted-foreground block">Valor Utilizado</span>
                                    <span className="font-medium">{formatCurrency(contract.usedValue)}</span>
                                  </div>

                                  <div>
                                    <span className="text-xs text-muted-foreground block">Saldo Disponível</span>
                                    <span className="font-medium text-green-600">
                                      {formatCurrency(contract.value - contract.usedValue)}
                                    </span>
                                  </div>
                                </div>

                                <div className="mt-2">
                                  <div className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
                                    <span>Utilização</span>
                                    <span>{usedPercentage.toFixed(1)}%</span>
                                  </div>
                                  <div className="h-2 w-full overflow-hidden rounded-full bg-gray-200">
                                    <div
                                      className={`h-full ${
                                        usedPercentage > 90
                                          ? "bg-red-500"
                                          : usedPercentage > 70
                                            ? "bg-yellow-500"
                                            : "bg-green-500"
                                      }`}
                                      style={{ width: `${Math.min(100, usedPercentage)}%` }}
                                    ></div>
                                  </div>
                                </div>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )}

                {selectedContractId && (
                  <div className="mt-4 flex items-start space-x-3 rounded-lg border border-blue-200 bg-blue-50/50 p-4 dark:border-blue-900 dark:bg-blue-950/30">
                    <Checkbox
                      id="vehicle-rental-mode-step1"
                      checked={isVehicleRental}
                      onCheckedChange={(checked) => handleToggleVehicleRental(Boolean(checked))}
                      className="mt-0.5"
                    />
                    <div className="space-y-1 leading-none">
                      <Label
                        htmlFor="vehicle-rental-mode-step1"
                        className="flex items-center gap-1.5 text-sm font-semibold cursor-pointer"
                      >
                        <Car className="h-4 w-4 text-primary" />
                        Pedido de Locação de Veículos
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Marque se este pedido for de locação de veículos para preencher competência, quantidade de veículos,
                        quilometragem mensal, quilometragem estimada, preço unitário, km excedente (opcional) e preço mensal global.
                      </p>
                    </div>
                  </div>
                )}
              </CardContent>
              <CardFooter className="flex justify-between">
                <div></div>
                <Button onClick={handleNext} disabled={!selectedContractId || availableContracts.length === 0}>
                  Próximo
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </CardFooter>
            </Card>
          )}

          {/* Etapa 2: Seleção/Confirmação do Fornecedor */}
          {currentStep === "supplier" && (
            <Card>
              <CardHeader>
                <CardTitle>{contractHasSupplier ? "Fornecedor do Contrato" : "Selecione um Fornecedor"}</CardTitle>
                <CardDescription>
                  {contractHasSupplier
                    ? "Confirme o fornecedor vinculado ao contrato selecionado"
                    : "Escolha um fornecedor compatível com os itens do contrato"}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="mb-4 flex items-center gap-2 rounded-md bg-gray-50 p-3">
                  <FileText className="h-5 w-5 text-gray-500" />
                  <div>
                    <p className="font-medium">{selectedContract?.number}</p>
                    <p className="text-sm text-gray-500">{selectedContract?.description}</p>
                  </div>
                  <ChevronRight className="ml-auto h-5 w-5 text-gray-400" />
                </div>

                {contractHasSupplier ? (
                  // Fornecedor já vinculado ao contrato
                  <>
                    {selectedSupplier ? (
                      <div className="rounded-lg border border-primary bg-primary/5 p-6">
                        <div className="flex items-start justify-between">
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-2">
                              <Building className="h-6 w-6 text-primary" />
                              <h3 className="text-xl font-semibold">{selectedSupplier.name}</h3>
                            </div>

                            <div className="grid gap-3 md:grid-cols-2 mt-4">
                              <div>
                                <p className="text-sm text-gray-500">CNPJ</p>
                                <p className="font-medium">{selectedSupplier.cnpj}</p>
                              </div>

                              <div>
                                <p className="text-sm text-gray-500">Categoria</p>
                                <p className="font-medium">{selectedSupplier.category}</p>
                              </div>

                              <div>
                                <p className="text-sm text-gray-500">Telefone</p>
                                <p className="font-medium">{selectedSupplier.contactPhone}</p>
                              </div>

                              <div>
                                <p className="text-sm text-gray-500">Email</p>
                                <p className="font-medium">{selectedSupplier.email}</p>
                              </div>

                              <div className="md:col-span-2">
                                <p className="text-sm text-gray-500">Endereço</p>
                                <p className="font-medium">{selectedSupplier.address}</p>
                                <p className="font-medium">
                                  {selectedSupplier.city}/{selectedSupplier.state} - CEP: {selectedSupplier.zipCode}
                                </p>
                              </div>

                              <div>
                                <p className="text-sm text-gray-500">Contato</p>
                                <p className="font-medium">{selectedSupplier.contactName}</p>
                              </div>

                              <div>
                                <p className="text-sm text-gray-500">Avaliação</p>
                                <div className="flex items-center gap-1">
                                  {Array.from({ length: 5 }).map((_, i) => (
                                    <span
                                      key={i}
                                      className={i < selectedSupplier.rating ? "text-yellow-500" : "text-gray-300"}
                                    >
                                      ★
                                    </span>
                                  ))}
                                  <span className="ml-1 text-sm">({selectedSupplier.rating}/5)</span>
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-white">
                            <Check className="h-5 w-5" />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex h-64 flex-col items-center justify-center text-center">
                        <Building className="mb-2 h-12 w-12 text-gray-300" />
                        <h3 className="text-lg font-medium">Fornecedor não encontrado</h3>
                        <p className="text-sm text-gray-500">
                          O contrato selecionado não possui um fornecedor vinculado.
                        </p>
                      </div>
                    )}
                  </>
                ) : (
                  // Sem fornecedor vinculado - mostrar opções compatíveis
                  <>
                    {availableSuppliers.length === 0 ? (
                      <div className="flex h-64 flex-col items-center justify-center text-center">
                        <Building className="mb-2 h-12 w-12 text-gray-300" />
                        <h3 className="text-lg font-medium">Nenhum fornecedor compatível</h3>
                        <p className="text-sm text-gray-500">
                          Não foram encontrados fornecedores com produtos compatíveis aos itens deste contrato.
                        </p>
                      </div>
                    ) : (
                      <>
                        <Alert className="mb-4">
                          <AlertCircle className="h-4 w-4" />
                          <AlertTitle>Fornecedores Sugeridos</AlertTitle>
                          <AlertDescription>
                            Este contrato não possui um fornecedor vinculado. Abaixo estão os fornecedores que possuem
                            produtos compatíveis com os itens do contrato.
                          </AlertDescription>
                        </Alert>

                        <div className="relative mb-4">
                          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                          <Input
                            placeholder="Buscar fornecedor por nome, razão social ou CNPJ..."
                            value={supplierSearchQuery}
                            onChange={(e) => setSupplierSearchQuery(e.target.value)}
                            className="pl-9 pr-9 h-10"
                          />
                          {supplierSearchQuery && (
                            <button
                              type="button"
                              onClick={() => setSupplierSearchQuery("")}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          )}
                        </div>

                        {filteredAvailableSuppliers.length === 0 ? (
                          <div className="flex flex-col items-center justify-center p-8 text-center border rounded-lg bg-muted/20">
                            <Building className="h-10 w-10 text-muted-foreground mb-2" />
                            <p className="font-medium text-foreground">Nenhum fornecedor encontrado</p>
                            <p className="text-sm text-muted-foreground mt-1">
                              Nenhum fornecedor compatível corresponde a &quot;{supplierSearchQuery}&quot;.
                            </p>
                            <Button
                              variant="outline"
                              size="sm"
                              className="mt-3"
                              onClick={() => setSupplierSearchQuery("")}
                            >
                              Limpar busca
                            </Button>
                          </div>
                        ) : (
                          <div className="space-y-4">
                            {filteredAvailableSuppliers.map((match) => (
                            <div
                              key={match.supplier.id}
                              className={`cursor-pointer rounded-lg border p-4 transition-all hover:border-primary hover:shadow-md ${
                                selectedSupplierId === match.supplier.id ? "border-primary bg-primary/5" : ""
                              }`}
                              onClick={() => setSelectedSupplierId(match.supplier.id)}
                            >
                              <div className="flex items-start justify-between">
                                <div className="flex-1">
                                  <div className="flex items-center gap-2 mb-2">
                                    <Building className="h-5 w-5 text-gray-500" />
                                    <h3 className="font-semibold">{match.supplier.name}</h3>
                                    <Badge
                                      variant="outline"
                                      className={
                                        match.matchPercentage === 100
                                          ? "bg-green-50 text-green-700 border-green-200"
                                          : match.matchPercentage >= 50
                                            ? "bg-blue-50 text-blue-700 border-blue-200"
                                            : "bg-yellow-50 text-yellow-700 border-yellow-200"
                                      }
                                    >
                                      {match.matchPercentage.toFixed(0)}% compatível
                                    </Badge>
                                  </div>

                                  <div className="grid gap-2 text-sm md:grid-cols-2 mt-3">
                                    <div>
                                      <span className="text-gray-500">CNPJ:</span>{" "}
                                      <span className="font-medium">{match.supplier.cnpj}</span>
                                    </div>
                                    <div>
                                      <span className="text-gray-500">Categoria:</span>{" "}
                                      <span className="font-medium">{match.supplier.category}</span>
                                    </div>
                                    <div>
                                      <span className="text-gray-500">Telefone:</span>{" "}
                                      <span className="font-medium">{match.supplier.contactPhone}</span>
                                    </div>
                                    <div>
                                      <span className="text-gray-500">Avaliação:</span>{" "}
                                      <span className="font-medium">
                                        {"★".repeat(match.supplier.rating)}
                                        {"☆".repeat(5 - match.supplier.rating)} ({match.supplier.rating}/5)
                                      </span>
                                    </div>
                                  </div>

                                  {match.matchedProducts.length > 0 && (
                                    <div className="mt-3 pt-3 border-t">
                                      <p className="text-sm text-gray-600 mb-2">
                                        <strong>Produtos compatíveis:</strong>
                                      </p>
                                      <div className="flex flex-wrap gap-2">
                                        {match.matchedProducts.slice(0, 3).map((product, idx) => (
                                          <Badge key={idx} variant="secondary" className="text-xs">
                                            {product}
                                          </Badge>
                                        ))}
                                        {match.matchedProducts.length > 3 && (
                                          <Badge variant="secondary" className="text-xs">
                                            +{match.matchedProducts.length - 3} mais
                                          </Badge>
                                        )}
                                      </div>
                                    </div>
                                  )}
                                </div>

                                {selectedSupplierId === match.supplier.id && (
                                  <div className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-white ml-3">
                                    <Check className="h-4 w-4" />
                                  </div>
                                )}
                              </div>
                            </div>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </>
                )}
              </CardContent>
              <CardFooter className="flex justify-between">
                <Button variant="outline" onClick={handleBack}>
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Voltar
                </Button>
                <Button
                  onClick={handleNext}
                  disabled={!selectedSupplierId || (!contractHasSupplier && availableSuppliers.length === 0)}
                >
                  Próximo
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </CardFooter>
            </Card>
          )}

          {/* Etapa 3: Seleção de Produtos ou Locação de Veículos */}
          {currentStep === "products" && (
            <Card>
              <CardHeader>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <CardTitle>
                      {isVehicleRental ? "Locação de Veículos do Contrato" : "Produtos do Contrato"}
                    </CardTitle>
                    <CardDescription>
                      {isVehicleRental
                        ? "Informe os dados completos de frota, quilometragem e valor mensal global para este pedido"
                        : "Selecione os produtos e quantidades para este pedido"}
                    </CardDescription>
                  </div>
                  {isVehicleRental && (
                    <Badge variant="secondary" className="w-fit flex items-center gap-1.5">
                      <Car className="h-3.5 w-3.5" />
                      Modo Locação de Veículos
                    </Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                <div className="mb-4 space-y-2">
                  <div className="flex flex-col gap-2 rounded-md bg-gray-50 p-3 sm:flex-row sm:items-center">
                    <div className="flex items-center gap-2">
                      <FileText className="h-5 w-5 text-gray-500" />
                      <div>
                        <p className="text-sm font-medium">{selectedContract?.number}</p>
                      </div>
                    </div>
                    <ChevronRight className="hidden h-5 w-5 text-gray-400 sm:block" />
                    <div className="flex items-center gap-2">
                      <Building className="h-5 w-5 text-gray-500" />
                      <div>
                        <p className="text-sm font-medium">{selectedSupplier?.name}</p>
                      </div>
                    </div>
                  </div>

                  <div className="grid gap-4 rounded-md border p-4 md:grid-cols-3">
                    <div>
                      <p className="text-sm text-gray-500">Valor Total do Contrato</p>
                      <p className="text-lg font-medium">{formatCurrency(selectedContract?.value || 0)}</p>
                    </div>
                    <div>
                      <p className="text-sm text-gray-500">Limite Disponível</p>
                      <p className="text-lg font-medium text-green-600">{formatCurrency(contractAvailableLimit)}</p>
                    </div>
                    <div>
                      <p className="text-sm text-gray-500">Saldo Após Pedido</p>
                      <p className={`text-lg font-medium ${isOverLimit ? "text-red-600" : "text-green-600"}`}>
                        {formatCurrency(remainingAfterOrder)}
                      </p>
                    </div>
                  </div>

                  {isOverLimit && (
                    <Alert className="mt-2 bg-amber-50 border-amber-300 text-amber-900 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200">
                      <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                      <AlertTitle className="font-bold">Extrapolação de Saldo Global Detectada</AlertTitle>
                      <AlertDescription className="text-xs">
                        O valor total deste pedido (<strong>{formatCurrency(totalOrderValue)}</strong>) excede o limite disponível do contrato (<strong>{formatCurrency(contractAvailableLimit)}</strong>) em <strong>{formatCurrency(totalOrderValue - contractAvailableLimit)}</strong>. O pedido poderá ser salvo normalmente e a extrapolação será registrada nos relatórios.
                      </AlertDescription>
                    </Alert>
                  )}

                  {/* Seletor de Modalidade do Pedido: Padrão vs Locação de Veículos */}
                  <div className="mt-3 flex items-start space-x-3 rounded-lg border border-blue-200 bg-blue-50/60 p-4 dark:border-blue-900 dark:bg-blue-950/30">
                    <Checkbox
                      id="vehicle-rental-mode-step3"
                      checked={isVehicleRental}
                      onCheckedChange={(checked) => handleToggleVehicleRental(Boolean(checked))}
                      className="mt-0.5"
                    />
                    <div className="space-y-1 leading-none">
                      <Label
                        htmlFor="vehicle-rental-mode-step3"
                        className="flex items-center gap-1.5 text-sm font-semibold cursor-pointer"
                      >
                        <Car className="h-4 w-4 text-primary" />
                        Pedido de Locação de Veículos (Frota / Quilometragem / Valor Mensal Global)
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Ative para mudar para o formulário completo de locação (mês de competência, quantidade de veículos,
                        quilometragem mensal, quilometragem estimada, preço unitário, valor por km excedente opcional e preço
                        mensal global). O desconto no saldo global do contrato funciona normalmente.
                      </p>
                    </div>
                  </div>
                </div>

                {isVehicleRental ? (
                  <div className="space-y-4">
                    {rentalItems.map((item, idx) => {
                      const autoCalc = (Number(item.vehicleQuantity) || 0) * (Number(item.unitPrice) || 0)
                      const showResetAuto =
                        item.manualGlobalPrice &&
                        item.unitPrice.trim() !== "" &&
                        Math.abs((Number(item.monthlyGlobalPrice) || 0) - autoCalc) > 0.01

                      return (
                        <div key={item.id} className="rounded-lg border p-4 space-y-4 bg-card">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                            <div className="flex items-center gap-2">
                              <Badge variant="outline" className="font-mono">
                                Item #{idx + 1}
                              </Badge>
                              <span className="text-sm font-semibold">Dados da Locação</span>
                            </div>
                            <div className="flex items-center gap-2">
                              {selectedContract && selectedContract.items.length > 0 && (
                                <Select
                                  value={item.contractItemId || "__none__"}
                                  onValueChange={(val) => handleApplyContractItemToRental(item.id, val)}
                                >
                                  <SelectTrigger className="h-8 text-xs w-[240px]">
                                    <SelectValue placeholder="Puxar item do contrato (opcional)" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="__none__">Preenchimento manual livre</SelectItem>
                                    {selectedContract.items.map((cItem) => (
                                      <SelectItem key={cItem.id} value={cItem.id}>
                                        {cItem.name} ({formatCurrency(cItem.unitPrice)})
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              )}
                              {rentalItems.length > 1 && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="text-destructive hover:text-destructive h-8"
                                  onClick={() => handleRemoveRentalItem(item.id)}
                                >
                                  <Trash2 className="h-4 w-4 mr-1" />
                                  Remover
                                </Button>
                              )}
                            </div>
                          </div>

                          <div className="grid gap-4 md:grid-cols-3">
                            <div className="space-y-1.5 md:col-span-2">
                              <Label htmlFor={`rental-name-${item.id}`}>Veículo / Descrição da Locação *</Label>
                              <Input
                                id={`rental-name-${item.id}`}
                                value={item.name}
                                onChange={(e) => handleRentalItemChange(item.id, "name", e.target.value)}
                                placeholder="Ex: Locação de Veículo Passeio 1.0, Van 16 Lugares, Caminhonete 4x4..."
                                required
                              />
                            </div>

                            <div className="space-y-1.5">
                              <Label htmlFor={`rental-comp-${item.id}`}>Mês de Competência *</Label>
                              <Input
                                id={`rental-comp-${item.id}`}
                                value={item.competenceMonth}
                                onChange={(e) => handleRentalItemChange(item.id, "competenceMonth", e.target.value)}
                                placeholder="Ex: 12/2026 ou Dezembro/2026"
                                required
                              />
                            </div>

                            <div className="space-y-1.5">
                              <Label htmlFor={`rental-qty-${item.id}`}>Quantidade de Veículos *</Label>
                              <Input
                                id={`rental-qty-${item.id}`}
                                type="number"
                                min="1"
                                step="1"
                                value={item.vehicleQuantity}
                                onChange={(e) => handleRentalItemChange(item.id, "vehicleQuantity", e.target.value)}
                                placeholder="Ex: 3"
                                required
                              />
                            </div>

                            <div className="space-y-1.5">
                              <Label htmlFor={`rental-mkm-${item.id}`}>Quilometragem Mensal (km) *</Label>
                              <Input
                                id={`rental-mkm-${item.id}`}
                                type="number"
                                min="0"
                                step="0.1"
                                value={item.monthlyKm}
                                onChange={(e) => handleRentalItemChange(item.id, "monthlyKm", e.target.value)}
                                placeholder="Ex: 3000"
                                required
                              />
                            </div>

                            <div className="space-y-1.5">
                              <Label htmlFor={`rental-ekm-${item.id}`}>Quilometragem Estimada (km) *</Label>
                              <Input
                                id={`rental-ekm-${item.id}`}
                                type="number"
                                min="0"
                                step="0.1"
                                value={item.estimatedKm}
                                onChange={(e) => handleRentalItemChange(item.id, "estimatedKm", e.target.value)}
                                placeholder="Ex: 3500"
                                required
                              />
                            </div>

                            <div className="space-y-1.5">
                              <Label htmlFor={`rental-unit-${item.id}`}>Preço Unitário (R$) *</Label>
                              <Input
                                id={`rental-unit-${item.id}`}
                                type="number"
                                min="0"
                                step="0.01"
                                value={item.unitPrice}
                                onChange={(e) => handleRentalItemChange(item.id, "unitPrice", e.target.value)}
                                placeholder="0.00"
                                required
                              />
                            </div>

                            <div className="space-y-1.5">
                              <Label htmlFor={`rental-excess-${item.id}`}>
                                Valor por Km Excedente (R$) <span className="text-xs text-muted-foreground font-normal">(opcional)</span>
                              </Label>
                              <Input
                                id={`rental-excess-${item.id}`}
                                type="number"
                                min="0"
                                step="0.01"
                                value={item.excessKmPrice}
                                onChange={(e) => handleRentalItemChange(item.id, "excessKmPrice", e.target.value)}
                                placeholder="Opcional (ex: 1.85)"
                              />
                            </div>

                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <Label htmlFor={`rental-global-${item.id}`}>Preço Mensal Global (R$) *</Label>
                                {showResetAuto && (
                                  <button
                                    type="button"
                                    onClick={() => handleResetRentalGlobalPrice(item.id)}
                                    className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline"
                                    title="Recalcular como Quantidade de Veículos × Preço Unitário"
                                  >
                                    <RotateCcw className="h-3 w-3" />
                                    Auto ({formatCurrency(autoCalc)})
                                  </button>
                                )}
                              </div>
                              <Input
                                id={`rental-global-${item.id}`}
                                type="number"
                                min="0"
                                step="0.01"
                                value={item.monthlyGlobalPrice}
                                onChange={(e) => handleRentalItemChange(item.id, "monthlyGlobalPrice", e.target.value)}
                                placeholder="0.00"
                                className="font-semibold"
                                required
                              />
                            </div>
                          </div>
                        </div>
                      )
                    })}

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <Button type="button" variant="outline" onClick={handleAddRentalItem}>
                        <Plus className="mr-2 h-4 w-4" />
                        Adicionar Outro Veículo / Lote
                      </Button>
                    </div>

                    <div className="rounded-lg border bg-muted/40 p-4 grid gap-3 sm:grid-cols-4 text-sm">
                      <div>
                        <span className="text-xs text-muted-foreground block">Total de Veículos</span>
                        <span className="font-semibold text-base">{rentalTotals.vehicles}</span>
                      </div>
                      <div>
                        <span className="text-xs text-muted-foreground block">Km Mensal Total</span>
                        <span className="font-semibold text-base">
                          {rentalTotals.monthlyKm.toLocaleString("pt-BR")} km
                        </span>
                      </div>
                      <div>
                        <span className="text-xs text-muted-foreground block">Km Estimada Total</span>
                        <span className="font-semibold text-base">
                          {rentalTotals.estimatedKm.toLocaleString("pt-BR")} km
                        </span>
                      </div>
                      <div className="sm:text-right">
                        <span className="text-xs text-muted-foreground block">Valor Total do Pedido (Mensal Global)</span>
                        <span className="font-bold text-lg text-primary">{formatCurrency(totalOrderValue)}</span>
                      </div>
                    </div>
                  </div>
                ) : selectedContract && selectedContract.items.length === 0 ? (
                  <div className="flex h-64 flex-col items-center justify-center text-center">
                    <ShoppingCart className="mb-2 h-12 w-12 text-gray-300" />
                    <h3 className="text-lg font-medium">Nenhum produto disponível</h3>
                    <p className="text-sm text-gray-500 max-w-md">
                      Este contrato não possui itens cadastrados no modelo padrão. Se for um contrato de locação de
                      veículos, marque a opção <strong>Pedido de Locação de Veículos</strong> acima.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        placeholder="Buscar produto pelo nome ou descrição..."
                        className="pl-9 pr-9"
                        value={productSearchQuery}
                        onChange={(e) => setProductSearchQuery(e.target.value)}
                      />
                      {productSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setProductSearchQuery("")}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                    {filteredContractItems.length === 0 ? (
                      <div className="flex h-32 flex-col items-center justify-center text-center border rounded-md">
                        <p className="text-sm text-gray-500">Nenhum produto correspondente encontrado.</p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto rounded-md border">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Produto</TableHead>
                              <TableHead>Qtd. Disponível</TableHead>
                              <TableHead>Valor Unitário</TableHead>
                              <TableHead>Quantidade</TableHead>
                              <TableHead>Valor Total</TableHead>
                              <TableHead></TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {filteredContractItems.map((item) => {
                              const selectedProduct = selectedProducts.find((p) => p.id === item.id)
                              const quantity = selectedProduct?.quantity || 0
                              const totalPrice = item.unitPrice * quantity
                              const originalQty = orderToEdit?.items.find((oItem) => oItem.contractItemId === item.id)?.quantity || 0
                              const availableQuantity = item.quantity - item.usedQuantity + originalQty

                              const isExceeded = quantity > availableQuantity && availableQuantity >= 0
                              const exceededQty = isExceeded ? quantity - availableQuantity : (availableQuantity < 0 ? quantity : 0)

                              return (
                                <TableRow key={item.id} className={quantity > 0 ? (isExceeded ? "bg-red-50/50 hover:bg-red-50/70" : "bg-blue-50/40 hover:bg-blue-50/60") : ""}>
                                  <TableCell>
                                    <div>
                                      <div className="flex items-center gap-2">
                                        <p className="font-medium">{item.name}</p>
                                        {quantity > 0 && !isExceeded && (
                                          <Badge variant="secondary" className="bg-blue-100 text-blue-800 text-[10px] py-0 px-1.5 h-4 font-normal">
                                            No Pedido
                                          </Badge>
                                        )}
                                        {exceededQty > 0 && (
                                          <Badge variant="destructive" className="bg-red-600 text-white text-[10px] py-0 px-1.5 h-4 font-semibold animate-pulse">
                                            Extrapolado (+{exceededQty})
                                          </Badge>
                                        )}
                                      </div>
                                      <p className="text-xs text-gray-500">{item.description}</p>
                                    </div>
                                  </TableCell>
                                  <TableCell>
                                    <div className="flex flex-col gap-1">
                                      <Badge
                                        variant={
                                          availableQuantity > item.quantity * 0.5
                                            ? "default"
                                            : availableQuantity > 0
                                              ? "secondary"
                                              : "destructive"
                                        }
                                      >
                                        {availableQuantity} de {item.quantity}
                                      </Badge>
                                      {exceededQty > 0 && (
                                        <span className="text-[11px] font-bold text-red-600">
                                          Excesso: +{exceededQty} un ({formatCurrency(exceededQty * item.unitPrice)})
                                        </span>
                                      )}
                                    </div>
                                  </TableCell>
                                  <TableCell>{formatCurrency(item.unitPrice)}</TableCell>
                                  <TableCell>
                                    <div className="flex w-32 items-center">
                                      <Button
                                        variant="outline"
                                        size="icon"
                                        className="h-8 w-8 rounded-r-none bg-transparent"
                                        onClick={() => handleProductSelection(item.id, Math.max(0, quantity - 1))}
                                        disabled={quantity === 0}
                                      >
                                        <Minus className="h-4 w-4" />
                                      </Button>
                                      <Input
                                        type="number"
                                        min="0"
                                        value={quantity}
                                        onChange={(e) => {
                                          const value = Number.parseInt(e.target.value) || 0
                                          handleProductSelection(item.id, Math.max(0, value))
                                        }}
                                        className={`h-8 rounded-none border-x-0 text-center ${exceededQty > 0 ? "border-red-500 font-bold text-red-600 bg-red-50" : ""}`}
                                      />
                                      <Button
                                        variant="outline"
                                        size="icon"
                                        className="h-8 w-8 rounded-l-none bg-transparent"
                                        onClick={() =>
                                          handleProductSelection(item.id, quantity + 1)
                                        }
                                      >
                                        <Plus className="h-4 w-4" />
                                      </Button>
                                    </div>
                                  </TableCell>
                                  <TableCell className={quantity > 0 ? "font-medium" : ""}>
                                    {formatCurrency(totalPrice)}
                                  </TableCell>
                                  <TableCell>
                                    {quantity > 0 && (
                                      <Button variant="ghost" size="sm" onClick={() => handleProductSelection(item.id, 0)}>
                                        Remover
                                      </Button>
                                    )}
                                  </TableCell>
                                </TableRow>
                              )
                            })}
                            {selectedProducts.length > 0 && (
                              <TableRow>
                                <TableCell colSpan={4} className="text-right font-bold">
                                  Valor Total do Pedido:
                                </TableCell>
                                <TableCell className="font-bold">{formatCurrency(totalOrderValue)}</TableCell>
                                <TableCell></TableCell>
                              </TableRow>
                            )}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
              <CardFooter className="flex justify-between">
                {editOrderId ? (
                  <Button variant="outline" onClick={() => router.push(`/dashboard/pedidos/${editOrderId}`)}>
                    Cancelar Edição
                  </Button>
                ) : (
                  <Button variant="outline" onClick={handleBack}>
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Voltar
                  </Button>
                )}
                <Button
                  onClick={handleNext}
                  disabled={
                    isVehicleRental
                      ? !isRentalFormValid
                      : selectedProducts.length === 0 || !selectedContract?.items.length
                  }
                >
                  Próximo
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </CardFooter>
            </Card>
          )}

          {/* Etapa 4: Revisão e Confirmação */}
          {currentStep === "review" && (
            <Card>
              <CardHeader>
                <CardTitle>Confirmar Pedido</CardTitle>
                <CardDescription>Preencha os dados finais e revise as informações do pedido</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-6">
                  {/* Resumo do Pedido */}
                  <div className="rounded-md border p-4 bg-gray-50">
                    <h3 className="font-semibold mb-3">Resumo do Pedido</h3>
                    <div className="grid gap-2 text-sm">
                      <div className="flex justify-between">
                        <span className="text-gray-600">Contrato:</span>
                        <span className="font-medium">{selectedContract?.number}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-600">Fornecedor:</span>
                        <span className="font-medium">{selectedSupplier?.name}</span>
                      </div>
                      {isVehicleRental && (
                        <div className="flex justify-between">
                          <span className="text-gray-600">Tipo de Pedido:</span>
                          <Badge variant="secondary" className="text-xs">
                            Locação de Veículos
                          </Badge>
                        </div>
                      )}
                      <div className="flex justify-between">
                        <span className="text-gray-600">
                          {isVehicleRental ? "Lotes / Veículos:" : "Quantidade de Itens:"}
                        </span>
                        <span className="font-medium">
                          {isVehicleRental
                            ? `${rentalItems.length} linha(s) • ${rentalTotals.vehicles} veículo(s)`
                            : selectedProducts.length}
                        </span>
                      </div>
                      <div className="flex justify-between pt-2 border-t">
                        <span className="text-gray-600 font-semibold">Valor Total:</span>
                        <span className="font-bold text-lg">{formatCurrency(totalOrderValue)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Formulário de Detalhes */}
                  <div className="space-y-4">
                    <h3 className="font-semibold">Informações do Solicitante</h3>

                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="requestedBy">Nome do Solicitante *</Label>
                        <Input
                          id="requestedBy"
                          name="requestedBy"
                          value={formData.requestedBy}
                          onChange={handleInputChange}
                          placeholder="Digite seu nome completo"
                          required
                        />
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="department">Departamento *</Label>
                        <Input
                          id="department"
                          name="department"
                          value={formData.department}
                          onChange={handleInputChange}
                          placeholder="Digite seu departamento"
                          required
                        />
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="deliveryDate">Data de Entrega</Label>
                        <DatePicker date={formData.deliveryDate} onDateChange={handleDateChange} id="deliveryDate" />
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="priority">Prioridade</Label>
                        <Select
                          value={formData.priority}
                          onValueChange={(value) => handleSelectChange("priority", value)}
                        >
                          <SelectTrigger id="priority">
                            <SelectValue placeholder="Selecione a prioridade" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="low">Baixa</SelectItem>
                            <SelectItem value="medium">Média</SelectItem>
                            <SelectItem value="high">Alta</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="deliveryAddress">Endereço de Entrega *</Label>
                      <Input
                        id="deliveryAddress"
                        name="deliveryAddress"
                        value={formData.deliveryAddress}
                        onChange={handleInputChange}
                        placeholder="Digite o endereço completo para entrega"
                        required
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="notes">Observações</Label>
                      <Textarea
                        id="notes"
                        name="notes"
                        value={formData.notes}
                        onChange={handleInputChange}
                        placeholder="Informações adicionais sobre o pedido"
                        rows={4}
                      />
                    </div>
                  </div>

                  <div>
                    <h3 className="font-semibold mb-3">
                      {isVehicleRental ? "Itens de Locação de Veículos" : "Produtos Selecionados"}
                    </h3>
                    <div className="overflow-x-auto rounded-md border">
                      {isVehicleRental ? (
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Veículo / Descrição</TableHead>
                              <TableHead>Competência</TableHead>
                              <TableHead className="text-right">Qtd. Veículos</TableHead>
                              <TableHead className="text-right">Km Mensal</TableHead>
                              <TableHead className="text-right">Km Estimada</TableHead>
                              <TableHead className="text-right">Preço Unit.</TableHead>
                              <TableHead className="text-right">Valor Km Exced.</TableHead>
                              <TableHead className="text-right">Preço Mensal Global</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {rentalItems.map((item) => (
                              <TableRow key={item.id}>
                                <TableCell className="font-medium">{item.name}</TableCell>
                                <TableCell>{item.competenceMonth}</TableCell>
                                <TableCell className="text-right">{Number(item.vehicleQuantity) || 0}</TableCell>
                                <TableCell className="text-right">
                                  {(Number(item.monthlyKm) || 0).toLocaleString("pt-BR")} km
                                </TableCell>
                                <TableCell className="text-right">
                                  {(Number(item.estimatedKm) || 0).toLocaleString("pt-BR")} km
                                </TableCell>
                                <TableCell className="text-right">
                                  {formatCurrency(Number(item.unitPrice) || 0)}
                                </TableCell>
                                <TableCell className="text-right">
                                  {item.excessKmPrice.trim() !== ""
                                    ? formatCurrency(Number(item.excessKmPrice) || 0)
                                    : "-"}
                                </TableCell>
                                <TableCell className="text-right font-medium">
                                  {formatCurrency(Number(item.monthlyGlobalPrice) || 0)}
                                </TableCell>
                              </TableRow>
                            ))}
                            <TableRow className="bg-gray-50">
                              <TableCell colSpan={7} className="text-right font-bold">
                                Valor Total do Pedido (Mensal Global):
                              </TableCell>
                              <TableCell className="text-right font-bold text-lg">
                                {formatCurrency(totalOrderValue)}
                              </TableCell>
                            </TableRow>
                          </TableBody>
                        </Table>
                      ) : (
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Código</TableHead>
                              <TableHead>Produto</TableHead>
                              <TableHead className="text-right">Quantidade</TableHead>
                              <TableHead className="text-right">Valor Unit.</TableHead>
                              <TableHead className="text-right">Total</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {selectedProductsWithDetails.map((product) => (
                              <TableRow key={product.id}>
                                <TableCell className="font-mono text-sm">{product.code}</TableCell>
                                <TableCell>
                                  <div>
                                    <p className="font-medium">{product.name}</p>
                                    {product.description && (
                                      <p className="text-xs text-gray-500">{product.description}</p>
                                    )}
                                  </div>
                                </TableCell>
                                <TableCell className="text-right">
                                  {product.quantity} {product.unit}
                                </TableCell>
                                <TableCell className="text-right">{formatCurrency(product.unitPrice)}</TableCell>
                                <TableCell className="text-right font-medium">
                                  {formatCurrency(product.totalPrice)}
                                </TableCell>
                              </TableRow>
                            ))}
                            <TableRow className="bg-gray-50">
                              <TableCell colSpan={4} className="text-right font-bold">
                                Valor Total do Pedido:
                              </TableCell>
                              <TableCell className="text-right font-bold text-lg">
                                {formatCurrency(totalOrderValue)}
                              </TableCell>
                            </TableRow>
                          </TableBody>
                        </Table>
                      )}
                    </div>
                  </div>
                </div>
              </CardContent>
              <CardFooter className="flex flex-wrap justify-between gap-2">
                <Button variant="outline" onClick={handleBack}>
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Voltar
                </Button>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    onClick={handleSaveAsDraft}
                    disabled={isSubmitting || !validateDetailsForm()}
                  >
                    {isSubmitting ? <LoadingSpinner className="h-4 w-4 mr-2" /> : <Save className="mr-2 h-4 w-4" />}
                    Salvar como Rascunho
                  </Button>
                  <Button onClick={() => handleSubmitOrder()} disabled={isSubmitting || !validateDetailsForm()}>
                    {isSubmitting ? <LoadingSpinner className="h-4 w-4 mr-2" /> : <Truck className="mr-2 h-4 w-4" />}
                    {editOrderId && orders.find((o) => o.id === editOrderId)?.status === "pendente" ? "Salvar Alterações" : "Finalizar Pedido"}
                  </Button>
                </div>
              </CardFooter>
            </Card>
          )}
        </>
      )}
    </div>
  )
}
